import { describe, expect, it } from 'vitest'
import { terminalQuestion } from '../terminalQuestion'

describe('terminal bekleme durumu', () => {
  it('soru yeniden çiziminde açık kalır ve soru kalkınca kapanır', () => {
    const rows = ['Do you want to proceed?', '❯ 1. Yes', '2. No', 'Esc to cancel']
    expect(terminalQuestion(rows)).toBe(true)
    expect(terminalQuestion([...rows])).toBe(true)
    expect(terminalQuestion(['Working', 'esc to cancel'])).toBe(false)
  })
})
