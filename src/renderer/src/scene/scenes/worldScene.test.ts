import { describe, expect, it, vi } from 'vitest'
import { createWorldModel, MAX_IN_FLIGHT } from './worldModel'
import { createWorldScene } from './worldScene'
import { LAND_MASK, MAP_COLS, MAP_ROWS } from './worldMap'

describe('worldScene', () => {
  it('en az 120x55 kara maskesi ve hem kara hem kıyı hücreleri üretir', () => {
    expect(MAP_COLS).toBeGreaterThanOrEqual(120)
    expect(MAP_ROWS).toBeGreaterThanOrEqual(55)
    let interior = 0
    let coast = 0
    for (let i = 0; i < LAND_MASK.length; i++) {
      if (LAND_MASK[i] === 1) interior += 1
      else if (LAND_MASK[i] === 2) coast += 1
    }
    expect(interior).toBeGreaterThan(800)
    expect(coast).toBeGreaterThan(300)
  })

  it('tutarlı bir başlangıç geçmişiyle açılır ve uçuşta paket bulunmaz', () => {
    const m = createWorldModel(42)
    expect(m.isMoving()).toBe(false)
    expect(m.packets.length).toBe(0)
    expect(m.totalRequests).toBeGreaterThan(20)
    expect(m.avgLatencyMs).toBeGreaterThan(20)
    expect(m.busiestRoute).not.toBeNull()
    expect(m.logs.length).toBeGreaterThan(0)
    expect(m.latencyHistory.length).toBeGreaterThan(10)
  })

  it('her char tuşunda paket gönderir, space kaynağı değiştirir, backspace geri çağırır', () => {
    const m = createWorldModel(77)
    const startReq = m.totalRequests
    const firstSource = m.sourceId

    m.input('space')
    expect(m.sourceId).not.toBe(firstSource)
    expect(m.isMoving()).toBe(true)

    m.input('char')
    expect(m.packets.length).toBe(1)
    expect(m.totalRequests).toBe(startReq + 1)
    expect(m.packets[0].from).toBe(m.sourceId)

    m.input('backspace')
    expect(m.packets[0].recalled).toBe(true)
    expect(m.totalRequests).toBe(startReq)
  })

  it('enter yeni bölge açar; tüm 17 bölge açıldıktan sonra da görünür dengeleme yapar', () => {
    const m = createWorldModel(99)
    const beforeRegions = m.activeIds.length
    const beforeLinks = m.links.length
    m.input('enter')
    expect(m.activeIds.length).toBe(beforeRegions + 1)
    expect(m.links.length).toBeGreaterThan(beforeLinks)

    // Kalan tüm bölgeleri aç.
    for (let i = 0; i < 6; i++) {
      for (let t = 0; t < 6000; t += 100) m.step(100)
      m.input('enter')
    }
    // 17 bölge dolduktan sonra yeni enter hâlâ halka ve paket üretir.
    for (let t = 0; t < 6000; t += 100) m.step(100)
    expect(m.isMoving()).toBe(false)
    m.input('enter')
    expect(m.rings.length).toBeGreaterThanOrEqual(1)
    expect(m.packets.length).toBeGreaterThanOrEqual(2)
  })

  it('40 hızlı tuşun her biri yeni görünür paket oluşturur', () => {
    const m = createWorldModel(42)
    let latest = -1
    for (let i = 0; i < 40; i++) {
      m.input('char')
      const pkt = m.packets[m.packets.length - 1]
      expect(pkt.id).toBeGreaterThan(latest)
      expect(pkt.fade).toBe(1)
      expect(pkt.progress).toBeLessThan(1)
      latest = pkt.id
      expect(m.packets.length).toBeLessThanOrEqual(MAX_IN_FLIGHT)
      m.step(16)
    }
    expect(m.retiringPackets.length).toBeGreaterThan(0)
    const fade = m.retiringPackets[0].fade
    m.step(16)
    expect(m.retiringPackets[0].fade).toBeLessThan(fade)
  })

  it('harita önbelleği piksel oranını izler ve CSS boyutunda çizilir', () => {
    const scale = vi.fn()
    const drawImage = vi.fn()
    const ctx = new Proxy({
      scale, drawImage,
      measureText: (text: string) => ({ width: text.length * 7 }),
      createLinearGradient: () => ({ addColorStop: () => {} })
    }, {
      get(target, key) {
        return key in target ? target[key as keyof typeof target] : () => {}
      },
      set() { return true }
    }) as unknown as CanvasRenderingContext2D
    const bitmaps: { width: number; height: number; getContext: () => CanvasRenderingContext2D }[] = []
    vi.stubGlobal('document', { createElement: () => {
      const bitmap = { width: 0, height: 0, getContext: () => ctx }
      bitmaps.push(bitmap)
      return bitmap
    } })
    try {
      vi.stubGlobal('devicePixelRatio', 2)
      const scene = createWorldScene(42)
      const frame = { width: 1500, height: 860, dock: { x: 0, y: 644, width: 460, height: 216 }, now: 0 }
      scene.draw(ctx, frame)
      expect(scale).toHaveBeenCalledWith(2, 2)
      const args = drawImage.mock.calls[0]
      expect(args).toHaveLength(5)
      expect(bitmaps[0].width).toBe(Math.round(Number(args[3]) * 2))
      expect(bitmaps[0].height).toBe(Math.round(Number(args[4]) * 2))
      scene.draw(ctx, frame)
      expect(bitmaps).toHaveLength(1)
      vi.stubGlobal('devicePixelRatio', 1)
      scene.draw(ctx, frame)
      expect(bitmaps).toHaveLength(2)
      expect(bitmaps[1].width * 2).toBe(bitmaps[0].width)
    } finally { vi.unstubAllGlobals() }
  })

  it('gerçekçi uzun yazımda (600+ tuş, space dahil) eşzamanlı yayları sınırlar ve 6 sn içinde durur', () => {
    const m = createWorldModel(123)
    for (let cycle = 0; cycle < 110; cycle++) {
      for (let k = 0; k < 5; k++) {
        m.input('char')
        m.step(160)
        expect(m.packets.length).toBeLessThanOrEqual(MAX_IN_FLIGHT)
      }
      m.input('space')
      m.step(160)
    }

    for (let t = 0; t < 6000; t += 50) m.step(50)
    expect(m.isMoving()).toBe(false)
    expect(m.packets.length).toBe(0)
    expect(m.rings.length).toBe(0)
  })
  it('eski koridorları unutur ve yeni açılan bölgeyi korur', () => {
    const m = createWorldModel(42)
    for (let i = 0; i < 300; i++) m.input('char')
    expect(m.topRoutes.reduce((sum, route) => sum + route.count, 0)).toBeLessThanOrEqual(256)
    let recent = m.sourceId
    for (let i = 0; i < 40; i++) {
      const before = new Set(m.activeIds)
      m.input('enter')
      expect(m.activeIds).toContain(recent)
      const opened = m.activeIds.find(id => !before.has(id))
      if (opened !== undefined) recent = opened
      m.input('space')
    }
  })

})
