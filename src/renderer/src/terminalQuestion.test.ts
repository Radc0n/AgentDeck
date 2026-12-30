import { describe, expect, it } from 'vitest'
import { terminalQuestion } from './terminalQuestion'

const screen = (text: string): string[] => text.split('\n')

describe('terminal soru yapısı', () => {
  it('Claude izin ve düzenleme sorularını seçim yapısıyla tanır', () => {
    for (const question of ['Do you want to proceed?', 'Do you want to make this edit to src/app.ts?']) {
      expect(terminalQuestion(screen(question + '\n❯ 1. Yes\n  2. Yes, and always allow\n  3. No\nEsc to cancel'))).toBe(true)
    }
  })
  it('Codex onayını seçeneklerden veya tam altbilgiden tanır', () => {
    expect(terminalQuestion(screen('Would you like to run the following command?\n$ npm test\n› 1. Yes, proceed\n  2. No, and tell Codex what to do differently'))).toBe(true)
    expect(terminalQuestion(['Press enter to confirm or esc to cancel'])).toBe(true)
    expect(terminalQuestion(['Run this command?', '❯ 1. Yes', '2. No', 'Esc to cancel'])).toBe(true)
    expect(terminalQuestion(['❯ 1. Yes', '2. No', 'Esc to cancel'])).toBe(true)
  })
  it('Grok ve Antigravity giriş ve erişim yapılarını tanır', () => {
    expect(terminalQuestion(['1 (o) Short answer', 'z (o) Type your answer here'])).toBe(true)
    expect(terminalQuestion(['↑/↓ navigate · y copy'])).toBe(true)
    expect(terminalQuestion(['↑/↓ navigate  [y] confirm'])).toBe(true)
    expect(terminalQuestion(['❯ Yes, allow access', '  No, deny access'])).toBe(true)
  })
  it('düz yazı, kod ve çalışan ekranı soru saymaz', () => {
    for (const text of [
      'The prompt says "Do you want to proceed?"',
      'Do you want to proceed?',
      'const footer = "Press enter to confirm or esc to cancel"',
      'Working…\nesc to interrupt',
      'Processing…\nesc to cancel',
      'Do you want to proceed?\n1. Yes\n2. No',
      '❯ npm test\n1. Yes\n2. No'
    ]) expect(terminalQuestion(screen(text)), text).toBe(false)
  })
  it('yanıtlanan ve görünür alanın üstünde kalan soruyu kapatır', () => {
    expect(terminalQuestion(['Do you want to proceed?', '❯ 1. Yes', '2. No'])).toBe(true)
    expect(terminalQuestion(['Running tests', 'esc to cancel'])).toBe(false)
    expect(terminalQuestion(['Do you want to proceed?', '❯ 1. Yes', '2. No', 'Running tests', 'esc to cancel'])).toBe(false)
    expect(terminalQuestion(['Press enter to confirm or esc to cancel', 'Running tests'])).toBe(false)
    expect(terminalQuestion(['Press enter to confirm or esc to cancel', ...Array<string>(30).fill('Working')])).toBe(false)
  })
  it('Claude izin altbilgisindeki ek ipuçlarını kabul eder', () => {
    for (const footer of ['Esc to cancel · Tab to amend', 'Esc to cancel · Tab to amend · ctrl+e to explain']) {
      expect(terminalQuestion([footer])).toBe(true)
      expect(terminalQuestion([
        'Bash command', '', '  npm test', '', 'Run the project tests.',
        '', 'Do you want to proceed?', '', '❯ 1. Yes',
        '  2. Yes, and don’t ask again for npm test', '  3. No', '',
        '────────────────────────────────────────', footer
      ])).toBe(true)
    }
  })
  it('açıklamalı ve serbest girişli Claude seçimini tam altbilgiden tanır', () => {
    for (const navigation of ['↑/↓ to navigate', 'Tab/Arrow keys to navigate']) {
      const rows = [
        'Which storage strategy fits this service?', '',
        '❯ 1. Local files', '     Keep data beside the application.',
        '  2. SQLite', '     Store structured records in one file.',
        '  3. Remote database', '     Share records across workers.',
        '  4. Type something.', '────────────────────────────────────────',
        '  5. Chat about this', '',
        'Enter to select · ' + navigation + ' · Esc to cancel'
      ]
      expect(terminalQuestion(rows)).toBe(true)
      expect(terminalQuestion(rows.slice(-3))).toBe(true)
    }
  })
  it('numaralı yanıtın altındaki normal Claude girişini soru saymaz', () => {
    for (const footer of ['? for shortcuts', '⏵⏵ bypass permissions on (shift+tab to cycle)']) {
      expect(terminalQuestion([
        'Here are the steps:', '1. Open the project.', '2. Run the tests.',
        '', '────────────────────────────────────────', '❯ explain the result',
        '────────────────────────────────────────', footer
      ])).toBe(false)
    }
  })

})
