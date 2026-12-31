import { execFileSync } from 'child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  buildClaudeHookSettings,
  ClaudeTitleSync,
  lastCustomTitle,
  lastWindowTitle
} from './claudeTitleSync'

const ID = 'term-1'
const custom = (title: string): string =>
  JSON.stringify({ type: 'custom-title', customTitle: title, sessionId: 's' })
const osc = (title: string): string => `\x1b]0;${title}\x07`

let dir: string
let transcript: string
let onTitle: ReturnType<typeof vi.fn<(terminalId: string, title: string) => void>>
let sync: ClaudeTitleSync

beforeEach(() => {
  vi.useFakeTimers()
  dir = mkdtempSync(join(tmpdir(), "agentdeck ad'"))
  transcript = join(dir, 'konusma.jsonl')
  onTitle = vi.fn()
  sync = new ClaudeTitleSync(() => dir, onTitle, 'darwin')
})

afterEach(() => {
  vi.useRealTimers()
  rmSync(dir, { recursive: true, force: true })
})

function runHook(event: 'SessionStart' | 'UserPromptSubmit', input: object): string {
  const settings = buildClaudeHookSettings(dir) as {
    hooks: Record<string, { hooks: { command: string }[] }[]>
  }
  return execFileSync('/bin/sh', ['-c', settings.hooks[event][0].hooks[0].command], {
    input: JSON.stringify(input),
    env: { ...process.env, AGENTDECK_TERMINAL_ID: ID }
  }).toString()
}

function showTitle(title: string): void {
  sync.handleOutput(ID, osc(title))
  vi.advanceTimersByTime(1_000)
}

describe('ayrıştırma', () => {
  it('son özel adı bulur, Claude başlığını ve yarım satırı atlar', () => {
    const text = ['m-title","customTitle":"yarım"}', custom('ilk'), custom('son'), '{"type":"ai-title","aiTitle":"x"}']
    expect(lastCustomTitle(text.join('\n'))).toBe('son')
    expect(lastCustomTitle('{"type":"user","message":"\\"custom-title\\""}')).toBeNull()
  })

  it('dönen simge başlığı değiştirmiş sayılmaz', () => {
    expect(lastWindowTitle(`${osc('◐ iş')}abc${osc('✳ iş')}`)).toBe('iş')
    expect(lastWindowTitle('düz çıktı')).toBeNull()
  })
})

describe.skipIf(process.platform === 'win32')('ClaudeTitleSync', () => {
  it('sekme adını sonraki mesajda bir kez verir', () => {
    sync.prepare(ID)
    expect(runHook('UserPromptSubmit', {})).toBe('')
    sync.setTitle(ID, 'yeni "ad" ığş')

    const output = JSON.parse(runHook('UserPromptSubmit', {}))
    expect(output.hookSpecificOutput).toEqual({
      hookEventName: 'UserPromptSubmit',
      sessionTitle: 'yeni "ad" ığş'
    })
    expect(runHook('UserPromptSubmit', {})).toBe('')
  })

  it('/rename sekmeye yansır ve bekleyen eski adı iptal eder', () => {
    sync.prepare(ID)
    runHook('SessionStart', { transcript_path: transcript })
    sync.setTitle(ID, 'sekmeden')
    writeFileSync(transcript, `${custom('elle')}\n`)
    showTitle('✳ elle')

    expect(onTitle.mock.calls).toEqual([[ID, 'elle']])
    expect(runHook('UserPromptSubmit', {})).toBe('')
  })

  it('sekmeden giden ad geri yankılanmaz, Claude başlığı sekmeyi değiştirmez', () => {
    sync.prepare(ID)
    runHook('SessionStart', { transcript_path: transcript })
    writeFileSync(transcript, '{"type":"ai-title","aiTitle":"Otomatik"}\n')
    showTitle('✳ Otomatik')
    sync.setTitle(ID, 'sekmeden')
    writeFileSync(transcript, `${custom('sekmeden')}\n`)
    showTitle('✳ sekmeden')

    expect(onTitle).not.toHaveBeenCalled()
  })

  it('kayıt geç yazılırsa eski ad sekmeyi geri almaz', () => {
    sync.prepare(ID)
    runHook('SessionStart', { transcript_path: transcript })
    writeFileSync(transcript, `${custom('eski')}\n`)
    showTitle('✳ eski')
    onTitle.mockClear()
    sync.setTitle(ID, 'yeni')
    showTitle('✳ yeni')
    expect(onTitle).not.toHaveBeenCalled()

    writeFileSync(transcript, `${custom('yeni')}\n${custom('eski')}\n`)
    showTitle('✳ eski ')
    writeFileSync(transcript, `${custom('üçüncü')}\n`)
    showTitle('✳ üçüncü')
    expect(onTitle).toHaveBeenLastCalledWith(ID, 'üçüncü')
  })

  it('terminal kapanınca dosyalarını siler', () => {
    sync.prepare(ID)
    runHook('SessionStart', { transcript_path: transcript })
    sync.setTitle(ID, 'ad')
    sync.forget(ID)

    expect(existsSync(join(dir, `${ID}.session.json`))).toBe(false)
    expect(existsSync(join(dir, `${ID}.title.json`))).toBe(false)
  })

  it('önceki açılıştan kalan dosyaları ilk Claude sekmesinde temizler', () => {
    writeFileSync(join(dir, 'eski.session.json'), '{}')
    sync.prepare(ID)
    expect(existsSync(join(dir, 'eski.session.json'))).toBe(false)
    sync.setTitle(ID, 'ad')
    sync.prepare('term-2')
    expect(existsSync(join(dir, `${ID}.title.json`))).toBe(true)
  })

  it('Claude olmayan terminalde ve Windows’ta hiçbir şey yapmaz', () => {
    sync.setTitle('kabuk', 'ad')
    expect(existsSync(join(dir, 'kabuk.title.json'))).toBe(false)
    expect(new ClaudeTitleSync(() => dir, onTitle, 'win32', () => false).prepare(ID)).toBeNull()
  })
})
