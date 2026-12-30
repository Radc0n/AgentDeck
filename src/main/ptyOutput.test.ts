import { describe, expect, it } from 'vitest'
import {
  advanceTitleSpinner,
  classifyPtyOutput,
  extractWindowTitles,
  isSpinnerTitle,
  looksLikeAgentIdle,
  looksLikeBlockingPrompt
} from './ptyOutput'

describe('classifyPtyOutput', () => {
  it('düz BEL bildirimi sayılır', () => {
    expect(classifyPtyOutput('\x07')).toBe('notify')
    expect(classifyPtyOutput('done\x07')).toBe('notify')
  })

  it('OSC 9 / 99 / 777 bildirimi sayılır', () => {
    expect(classifyPtyOutput('\x1b]9;turn complete\x07')).toBe('notify')
    expect(classifyPtyOutput('\x1b]99;i=1:d=0:p=body;done\x07')).toBe('notify')
    expect(classifyPtyOutput('\x1b]777;notify;Grok;Cevap hazir\x1b\\')).toBe('notify')
  })

  it('başlık ve OSC 9;4 progress canlılık sayılır', () => {
    expect(classifyPtyOutput('\x1b]9;4;1;40\x07')).toBe('activity')
    expect(classifyPtyOutput('\x1b]0;✳ Grok\x07')).toBe('activity')
    expect(classifyPtyOutput('\x1b]2;session\x07')).toBe('activity')
  })

  it('OSC 9;9 cwd, 777 precmd ve renk gürültüdür', () => {
    expect(classifyPtyOutput('\x1b]9;9;C:\\proj\x07')).toBe('noise')
    expect(classifyPtyOutput('\x1b]777;precmd\x07')).toBe('noise')
    expect(classifyPtyOutput('\x1b]104;255\x07')).toBe('noise')
  })

  it('yalnız CSI yeniden çizimi gürültüdür', () => {
    expect(classifyPtyOutput('\x1b[2J\x1b[H\x1b[0m')).toBe('noise')
  })

  it('görünür metin içeriktir', () => {
    expect(classifyPtyOutput('ajan cevabı')).toBe('content')
    expect(classifyPtyOutput('\x1b[2mthinking\x1b[0m')).toBe('content')
  })

  it('Grok seçmeli soru kartı bildirimi sayılır', () => {
    expect(looksLikeBlockingPrompt('z (o) Type your answer here')).toBe(true)
    expect(
      classifyPtyOutput('1 (o) Kısa tek satır\r\nz (o) Type your answer here')
    ).toBe('notify')
    expect(classifyPtyOutput('↑/↓ navigate · y copy')).toBe('notify')
  })

  it('onay kartı da bildirimi sayılır', () => {
    expect(classifyPtyOutput('Always allow on all sessions')).toBe('notify')
  })

  it('sıradan metindeki navigate/copy bildirim değildir', () => {
    expect(looksLikeBlockingPrompt('please navigate the repo then copy files')).toBe(
      false
    )
    expect(classifyPtyOutput('please navigate the repo then copy files')).toBe(
      'content'
    )
  })

  it('Antigravity onay / picker TUI bildirimi sayılır', () => {
    expect(looksLikeBlockingPrompt('No, deny access')).toBe(true)
    expect(looksLikeBlockingPrompt('Yes, allow access')).toBe(true)
    expect(looksLikeBlockingPrompt('Yes, and always allow git status')).toBe(true)
    expect(classifyPtyOutput('↑/↓ navigate  [y] confirm')).toBe('notify')
  })

  it('Antigravity idle footer content değil activity sayılır', () => {
    const idleFrame = '? for shortcuts            Gemini 3.8 Flash (High)\n12:00:01'
    expect(looksLikeAgentIdle(idleFrame)).toBe(true)
    expect(classifyPtyOutput(idleFrame)).toBe('activity')
  })

  it('çalışan turdaki esc to cancel idle sayılmaz', () => {
    const busyFrame = 'esc to cancel\n? for shortcuts            Gemini'
    expect(looksLikeAgentIdle(busyFrame)).toBe(false)
    expect(classifyPtyOutput(busyFrame)).toBe('content')
  })
})

describe('Cursor Agent idle', () => {
  it('çalışırken ctrl+c to stop varken idle değildir', () => {
    expect(looksLikeAgentIdle('⠠⠛ Working → Add a follow-up ctrl+c to stop Grok 4.7')).toBe(false)
  })

  it('bitince yalnız Add a follow-up kalır', () => {
    const frame = '→ Add a follow-up Grok 4.7 256K High Fast · 5.3% ~/myProjects/AgentDeck'
    expect(looksLikeAgentIdle(frame)).toBe(true)
    expect(classifyPtyOutput(frame)).toBe('activity')
  })
})

describe('başlık spinner', () => {
  it('Claude ◐ ve braille spinner çalışıyor sayılır, ✳ ve düz başlık sayılmaz', () => {
    expect(isSpinnerTitle('◐ Claude Code')).toBe(true)
    expect(isSpinnerTitle('◓ Merhaba')).toBe(true)
    expect(isSpinnerTitle('⠇ AgentDeck')).toBe(true)
    expect(isSpinnerTitle('✳ Merhaba')).toBe(false)
    expect(isSpinnerTitle('Merhaba yaz')).toBe(false)
    expect(isSpinnerTitle('')).toBe(false)
  })

  it('OSC 0 / 2 başlıklarını BEL ve ST sonlandırıcısıyla çıkarır', () => {
    expect(extractWindowTitles('\x1b]0;◐ A\x07x\x1b]2;B\x1b\\\x1b]9;4;1\x07')).toEqual(['◐ A', 'B'])
  })

  it('Claude turu: spinner → ✳ geçişi tamamlanma', () => {
    let state = advanceTitleSpinner(false, '\x1b]0;✳ Claude Code\x07')
    expect(state).toEqual({ spinning: false, completed: false })
    state = advanceTitleSpinner(state.spinning, '\x1b]0;◐ Claude Code\x07')
    expect(state).toEqual({ spinning: true, completed: false })
    state = advanceTitleSpinner(state.spinning, 'metin, başlık yok')
    expect(state).toEqual({ spinning: true, completed: false })
    state = advanceTitleSpinner(state.spinning, '\x1b]0;✳ Merhaba\x07')
    expect(state).toEqual({ spinning: false, completed: true })
  })

  it('aynı parçada dönüp biten spinner da tamamlanmadır', () => {
    expect(advanceTitleSpinner(false, '\x1b]0;⠏ X\x07\x1b]0;Merhaba yaz\x07')).toEqual({
      spinning: false,
      completed: true
    })
  })
})

it('izin sorusunu biten yanıttan ayrı tanır', () => {
  expect(looksLikeBlockingPrompt('Yes, allow access')).toBe(true)
  expect(looksLikeBlockingPrompt('Type your answer here')).toBe(true)
  expect(looksLikeBlockingPrompt('All tests passed. Work completed.')).toBe(false)
})
