import { describe, expect, it, vi } from 'vitest'
import { drawCaret, observeCaret } from './theme'

describe('imleç hasar alanı', () => {
  function context() {
    return {
      getTransform: () => ({
        transformPoint: ({ x, y }: { x: number; y: number }) => ({ x: x * 2 + 100, y: y * 2 + 40 })
      }),
      save: vi.fn(), restore: vi.fn(), fillRect: vi.fn(), fillStyle: ''
    }
  }
  it('sönük imleci de Retina ve kamera dönüşümüyle bildirir', () => {
    const target = context()
    const ctx = target as unknown as CanvasRenderingContext2D
    const observer = vi.fn()
    observeCaret(ctx, observer)
    drawCaret(ctx, 10, 20, 14, 500)
    expect(observer).toHaveBeenCalledWith({ x: 118, y: 78, width: 7, height: 32 })
    expect(target.fillRect).not.toHaveBeenCalled()
    observeCaret(ctx)
    drawCaret(ctx, 10, 20, 14, 0)
    expect(observer).toHaveBeenCalledTimes(1)
    expect(target.fillRect).toHaveBeenCalledOnce()
  })
  it('sabit imleç için yinelenen hasar istemez', () => {
    const ctx = context() as unknown as CanvasRenderingContext2D
    const observer = vi.fn()
    observeCaret(ctx, observer)
    drawCaret(ctx, 10, 20, 14, 0, true)
    expect(observer).not.toHaveBeenCalled()
    observeCaret(ctx)
  })
})
