import { afterEach, describe, expect, it, vi } from 'vitest'
import { SCENES } from './registry'

/** Her çağrıyı yutan 2B bağlam; ölçüm ve dönüşüm dışındaki sonuçlar kullanılmaz. */
function fakeContext(): CanvasRenderingContext2D {
  const special: Record<string, unknown> = {
    measureText: (text: string) => ({ width: text.length * 7 }),
    getTransform: () => ({ a: 2 }),
    createLinearGradient: () => ({ addColorStop: () => {} }),
    createRadialGradient: () => ({ addColorStop: () => {} })
  }
  return new Proxy({} as Record<string, unknown>, {
    get: (target, key: string) => target[key] ?? special[key] ?? (() => {}),
    set: (target, key: string, value) => {
      target[key] = value
      return true
    }
  }) as unknown as CanvasRenderingContext2D
}

describe('sahne kapanınca bellek', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('hiçbir sahne tam ekran bitmap tutmaz ve yeniden açılınca çizebilir', () => {
    const bitmaps: { width: number; height: number }[] = []
    vi.stubGlobal('devicePixelRatio', 2)
    vi.stubGlobal('document', {
      createElement: () => {
        const canvas = { width: 0, height: 0, getContext: fakeContext }
        bitmaps.push(canvas)
        return canvas
      }
    })
    const frame = { width: 1500, height: 860, dock: { x: 0, y: 644, width: 460, height: 216 }, now: 0 }
    const isLarge = (item: { width: number; height: number }): boolean => item.width * item.height > 10_000
    for (const entry of SCENES) {
      const scene = entry.create(7)
      for (let i = 0; i < 80; i++) scene.step(100)
      scene.draw(fakeContext(), frame)
      scene.releaseResources?.()
      expect(bitmaps.filter(isLarge), entry.kind).toEqual([])
      expect(() => scene.draw(fakeContext(), frame)).not.toThrow()
      scene.releaseResources?.()
    }
    expect(bitmaps.length).toBeGreaterThan(0)
  })
})
