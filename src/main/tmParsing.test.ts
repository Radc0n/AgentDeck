import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir, homedir } from 'os'
import { join } from 'path'
import type { TmRegistryEntry, TmVerdict } from '../shared/tmBoard'
import { agentState, effectiveVerdict, extractClaude, extractCodex, parseStatus, parseTurns, readTail, runState, turnSpans } from './tmParsing'

const status = (state = 'SUCCESS', result = 'DONE', turn = 1): string => `wrong-name\t${state}\t${result}\tsession\t123\t42\ttree-unchanged\thead\twith-tab\tbackend=codex:gpt-test\tturn=${turn}\n`
const event = (value: object): string => JSON.stringify({ agent: 'worker', turn: 1, backend: 'claude', model: 'test', session: 'session', at: '2026-12-21T12:00:00Z', ...value }) + '\n'
const claude = (content: object[], other: object = {}): string => JSON.stringify({ type: 'assistant', timestamp: '2026-12-21T12:00:00Z', message: { content }, ...other }) + '\n'
const tool = (name: string, input: object): string => claude([{ type: 'tool_use', name, input }])
const codex = (item: object): string => JSON.stringify({ type: 'item.completed', item }) + '\n'
const registry = { ended_at: null, manager_pid: null } as TmRegistryEntry
const temp: string[] = []
afterEach(() => { for (const path of temp.splice(0)) rmSync(path, { recursive: true, force: true }) })

describe('terminal manager status and derivations', () => {
  it('parses positional columns, trailing metadata, and defensive head tabs', () => {
    expect(parseStatus(status(), 'worker')).toMatchObject({ name: 'worker', status: 'SUCCESS', ctx: 123, secs: 42, head: 'head\twith-tab', backend: 'codex', model: 'gpt-test', turn: 1 })
    expect(parseStatus('worker\tRUNNING\t-\tuuid\t-\t-\t-\tstarted 12:00:00, log /tmp/test\tbackend=claude:opus\tturn=2\n', 'worker')).toMatchObject({ status: 'RUNNING', note: '-', head: 'started 12:00:00, log /tmp/test', ctx: null, secs: null, turn: 2 })
    expect(parseStatus('w\tSUCCESS\tDONE\ts\t-\t-\t-\thead\n', 'w')).toMatchObject({ backend: null, turn: null })
    expect(parseStatus('w\tRUNNING', 'w')).toBeNull()
    expect(parseStatus(status().trimEnd(), 'w')).toBeNull()
  })
  it('pairs latest events, infers missing starts, and marks unmatched turns lost', () => {
    const events = parseTurns(event({ event: 'start' }) + event({ event: 'start', at: '2026-12-21T12:01:00Z' }) + event({ event: 'end', secs: 2 }) + event({ turn: 2, event: 'start' }) + event({ turn: 3, event: 'end', secs: 60 }) + event({ turn: 4, event: 'start' }) + 'garbage\n' + event({ turn: 5, event: 'start' }).trimEnd())
    const spans = turnSpans(events, 4)
    expect(spans).toHaveLength(4)
    expect(spans[0].startedAt).toBe('2026-12-21T12:01:00Z')
    expect(spans[1].lost).toBe(true)
    expect(spans[2].startedAt).toBe('2026-12-21T11:59:00.000Z')
    expect(spans[3]).toMatchObject({ lost: false, endedAt: null })
  })
  it('expires verdicts after a newer turn', () => {
    const verdict = { verdict: 'reject', turn: 2 } as TmVerdict
    expect(effectiveVerdict(verdict, 1)).toBe('reject')
    expect(effectiveVerdict(verdict, 2)).toBe('reject')
    expect(effectiveVerdict(verdict, 3)).toBe('none')
    expect(effectiveVerdict(null, 1)).toBe('none')
  })
  it('derives states and applies finished, dead-manager, missing-dir and inactivity rules', () => {
    expect(agentState(null, false)).toBe('queued')
    expect(agentState(parseStatus(status('RUNNING'), 'w'), true)).toBe('failed')
    expect(agentState(parseStatus(status('SUCCESS', '-'), 'w'), false)).toBe('partial')
    expect(agentState(parseStatus(status('SUCCESS', 'BLOCKED'), 'w'), false)).toBe('blocked')
    expect(runState(registry, false, null, false, 2_000_000)).toBe('stale')
    expect(runState(registry, false, 1, false, 2_000_000)).toBe('stale')
    expect(runState(registry, false, 1, true, 2_000_000)).toBe('active')
    expect(runState({ ...registry, manager_pid: 123 }, false, 1, true, 2_000_000, () => false)).toBe('stale')
    expect(runState({ ...registry, manager_pid: 123 }, false, 2_000_000, false, 2_000_000, () => true)).toBe('active')
    expect(runState(registry, true, null, false, 2_000_000)).toBe('finished')
    expect(runState({ ...registry, ended_at: 'now' }, false, null, false, 2_000_000)).toBe('finished')
  })
})
describe('last actions', () => {
  it('extracts tools, shortens paths, and handles command and pattern keys', () => {
    expect(extractClaude(tool('Read', { file_path: '/repo/src/a.ts' }), '/repo')?.text).toBe('Read src/a.ts')
    expect(extractClaude(tool('Write', { file_path: join(homedir(), 'demo.ts') }), '/repo')?.text).toBe('Write ~/demo.ts')
    expect(extractClaude(tool('Bash', { command: 'echo   hello\nnext' }), '/repo')?.text).toBe('Bash echo hello')
    expect(extractClaude(tool('Grep', { pattern: 'needle', path: '/repo' }), '/repo')?.text).toBe('Grep needle')
    expect(extractClaude(tool('Custom', { path: '/repo/a' }), '/repo')?.text).toBe('Custom a')
  })
  it('takes the last recognizable block and line, skips sidechains, partial lines, and garbage', () => {
    const text = 'partial first line\n' + tool('Read', { file_path: '/repo/a' }) + claude([{ type: 'thinking' }, { type: 'text', text: 'Hello   world\nsecond' }]) + claude([{ type: 'text', text: 'side' }], { isSidechain: true }) + 'garbage\n{"partial":'
    expect(extractClaude(text, '/repo')).toMatchObject({ kind: 'text', tool: null, text: 'Hello world' })
    expect(extractClaude(claude([{ type: 'text', text: 'old' }, { type: 'tool_use', name: 'Read', input: { file_path: '/repo/a' } }]), '/repo')?.text).toBe('Read a')
    expect(extractClaude('garbage\n{}\n', '/repo')).toBeNull()
    expect(extractClaude(tool('Bash', { command: 'x'.repeat(200) }), '/repo')?.text).toHaveLength(80)
  })
  it('extracts codex commands, changes, text and schema tools; ignores wrappers', () => {
    const at = '2026-12-21T12:00:00Z'
    expect(extractCodex('WARNING\n' + codex({ type: 'command_execution', command: '/bin/zsh -lc "echo hello"' }) + codex({ type: 'tool_call', tool: 'exec' }), '/repo', at)).toMatchObject({ text: 'Bash echo hello', at, source: 'codex-log' })
    expect(extractCodex(codex({ type: 'file_change', changes: [{ path: '/repo/a' }, { path: '/repo/b' }] }), '/repo', at)?.text).toBe('Edit a +1')
    expect(extractCodex(codex({ type: 'agent_message', text: 'Done\nmore' }), '/repo', at)?.text).toBe('Done')
    expect(extractCodex(codex({ type: 'mcp_tool_call', server: 's', tool: 't' }), '/repo', at)?.text).toBe('s/t')
    expect(extractCodex(codex({ type: 'web_search', query: 'test' }), '/repo', at)?.text).toBe('WebSearch test')
    expect(extractCodex('garbage', '/repo', at)).toBeNull()
  })
  it('reads at most 16 KB and discards the first partial line after seeking', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tm-tail-')); temp.push(dir)
    const path = join(dir, 'log')
    const old = tool('Bash', { command: 'old' })
    const newest = tool('Read', { file_path: '/repo/new' })
    writeFileSync(path, old + 'x'.repeat(20000) + '\n' + newest)
    const tail = readTail(path)!
    expect(Buffer.byteLength(tail.text)).toBeLessThanOrEqual(16384)
    expect(tail.text).toBe(newest)
    expect(extractClaude(tail.text, '/repo')?.text).toBe('Read new')
    writeFileSync(path, 'x'.repeat(20000))
    expect(readTail(path)?.text).toBe('')
    expect(readTail(join(dir, 'missing'))).toBeNull()
  })
})
