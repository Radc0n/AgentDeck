import { describe, expect, it, vi } from 'vitest'
import { createDockPeek } from './dockPeek'

describe('köşedeki terminali açma', () => {
  it('fare oynatılınca açılır, yazınca kapanır, titremeyle geri açılmaz', () => {
    const onChange = vi.fn()
    const peek = createDockPeek(onChange)
    peek.move(100, 100)
    expect(onChange).not.toHaveBeenCalled()
    peek.move(110, 105)
    expect(onChange).toHaveBeenLastCalledWith(true)
    peek.type()
    expect(onChange).toHaveBeenLastCalledWith(false)
    peek.move(112, 105)
    peek.type()
    peek.move(114, 105)
    expect(onChange).toHaveBeenCalledTimes(2)
  })
  it('tekerlekle açılır, fare çıkınca kapanır ve yeniden girişte sıfırdan sayar', () => {
    const onChange = vi.fn()
    const peek = createDockPeek(onChange)
    peek.wheel()
    peek.leave()
    expect(onChange.mock.calls).toEqual([[true], [false]])
    peek.move(400, 10)
    expect(onChange).toHaveBeenCalledTimes(2)
  })
})
