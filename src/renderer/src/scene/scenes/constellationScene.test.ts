import { describe, expect, it } from 'vitest'
import { createConstellationModel } from './constellationModel'
import { createConstellationScene } from './constellationScene'
import { CONSTELLATION_NAMES } from './constellationData'

function advance(step: (dt: number) => void, totalMs: number, stepMs = 50): void {
  for (let elapsed = 0; elapsed < totalMs; elapsed += stepMs) {
    step(Math.min(stepMs, totalMs - elapsed))
  }
}

describe('takımyıldız sahnesi', () => {
  it('boş başlamaz ve hareketsiz başlar', () => {
    const model = createConstellationModel(42)
    expect(model.completedCount).toBeGreaterThanOrEqual(3)
    expect(model.isMoving()).toBe(false)
  })

  it('char yıldızı besler, backspace söndürür, space tamamlayıp bağlar', () => {
    const model = createConstellationModel(17)
    const initialCharge = model.forming.charge
    const initialStars = model.active.stars.length
    const initialEdges = model.active.edges.length

    model.input('char')
    expect(model.forming.charge).toBeGreaterThan(initialCharge)
    expect(model.active.stars.length).toBe(initialStars)

    const brighter = model.forming.charge
    model.input('backspace')
    expect(model.forming.charge).toBeLessThan(brighter)

    model.input('space')
    expect(model.active.stars.length).toBe(initialStars + 1)
    expect(model.active.edges.length).toBeGreaterThan(initialEdges)
  })

  it('enter takımyıldızı adlandırıp kapatır, yenisini açar ve kamera kayar', () => {
    const model = createConstellationModel(88)
    const beforeCompleted = model.completedCount
    const prevActive = model.active
    const prevCamX = model.cameraX
    const prevCamY = model.cameraY

    model.input('char')
    model.input('space')
    model.input('enter')

    expect(prevActive.finished).toBe(true)
    expect(prevActive.name.length).toBeGreaterThan(0)
    expect(model.completedCount).toBe(beforeCompleted + 1)
    expect(model.active).not.toBe(prevActive)
    expect(model.isMoving()).toBe(true)

    advance((dt) => model.step(dt), 4500, 32)
    expect(model.isMoving()).toBe(false)
    expect(Math.hypot(model.cameraX - prevCamX, model.cameraY - prevCamY)).toBeGreaterThan(100)
  })

  it('gökyüzü dolunca en eski takımyıldızlar yavaşça söner ve 6 sn içinde durulur', () => {
    const model = createConstellationModel(2025)
    for (let i = 0; i < 8; i++) {
      model.input('char')
      model.input('space')
      model.input('enter')
    }
    const fadingCount = model.groups.filter((g) => g.fading).length
    expect(fadingCount).toBeGreaterThan(0)

    advance((dt) => model.step(dt), 5500, 32)
    expect(model.isMoving()).toBe(false)
    expect(model.completedCount).toBeLessThanOrEqual(8)
  })

  it('1500+ gerçekçi tuşta takımyıldızlar 6–11 yıldızda kendi kapanır ve birbirine girmez', () => {
    const model = createConstellationModel(77)
    // 260 kelime × (5 harf + 1 boşluk) = 1560 tuş (hiç enter basmadan).
    for (let w = 0; w < 260; w++) {
      for (let c = 0; c < 5; c++) model.input('char')
      model.input('space')
      advance((dt) => model.step(dt), 120, 30)
    }
    advance((dt) => model.step(dt), 4500, 32)
    expect(model.isMoving()).toBe(false)

    const live = model.groups.filter((g) => !g.fading)
    expect(live.length).toBeGreaterThanOrEqual(4)
    for (const g of live) {
      expect(g.stars.length).toBeLessThanOrEqual(11)
      if (g.finished) {
        expect(g.name.length).toBeGreaterThan(0)
        expect(g.stars.length).toBeGreaterThanOrEqual(4)
      }
    }
    // Canlı takımyıldızlar birbirinden güvenli mesafede kalır.
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const d = Math.hypot(live[i].cx - live[j].cx, live[i].cy - live[j].cy)
        expect(d).toBeGreaterThanOrEqual(300)
      }
    }
  })

  it('enter basmadan type:400 ile tek düz çizgiye uzamaz, birden çok şekil kapatır', () => {
    const model = createConstellationModel(314)
    const startCompleted = model.completedCount
    for (let i = 0; i < 400; i++) {
      model.input('char')
      model.step(30)
    }
    expect(model.active.stars.length).toBeLessThanOrEqual(11)
    expect(model.groups.some((g) => g.finished && g.id > startCompleted + 1)).toBe(true)
  })

  it('uzun seanslar için zengin ad havuzu sunar ve deterministiktir', () => {
    expect(CONSTELLATION_NAMES.length).toBeGreaterThanOrEqual(45)

    const a = createConstellationScene(55)
    const b = createConstellationScene(55)
    a.input('char')
    b.input('char')
    expect(a.isMoving()).toBe(b.isMoving())
  })
  it('200 enter boyunca farklı ve numarasız katalog adları verir', () => {
    const m = createConstellationModel(42)
    const names = new Set<string>()
    for (let i = 0; i < 200; i++) {
      const group = m.active
      m.input('enter')
      expect(group.name).not.toMatch(/ \d+$/)
      names.add(group.name)
      m.step(3000)
    }
    expect(names.size).toBe(200)
  })

})
