import { describe, expect, it } from 'vitest'
import { createNotesModel } from './notesModel'
import { createNotesScene } from './notesScene'
import { computeCardRect } from './notesCard'
import { NOTE_SCRIPTS, NEWBORN_TEMPLATES } from './notesScripts'
import type { SceneFrame } from '../types'

function overlaps(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }): boolean {
  return !(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y)
}

function advance(step: (dt: number) => void, totalMs: number, stepMs = 50): void {
  for (let elapsed = 0; elapsed < totalMs; elapsed += stepMs) {
    step(Math.min(stepMs, totalMs - elapsed))
  }
}

describe('not ağı sahnesi', () => {
  it('120–180 başlangıç notu üretir ve ilk çizim öncesi yerleşir', () => {
    const model = createNotesModel(42)
    expect(model.nodes.length).toBeGreaterThanOrEqual(120)
    expect(model.nodes.length).toBeLessThanOrEqual(180)
    expect(model.edges.length).toBeGreaterThan(180)
    expect(model.isMoving()).toBe(false)
  })

  it('her tuş tam bir karakter yazar, backspace tam bir karakter siler', () => {
    const model = createNotesModel(7)
    const startLen = Array.from(model.activeText).length
    model.input('char')
    expect(Array.from(model.activeText).length).toBe(startLen + 1)
    model.input('space')
    expect(Array.from(model.activeText).length).toBe(startLen + 2)
    model.input('backspace')
    expect(Array.from(model.activeText).length).toBe(startLen + 1)
  })

  it('[[bağlantı]] tamamlanınca gerçek bağlantı eklenir ve nabız başlar', () => {
    const model = createNotesModel(19)
    const startEdges = model.edges.length
    // İlk notun tüm metnini yazarak [[bağlantı]] kapanışlarını tetikle.
    for (let i = 0; i < 160; i++) {
      model.input('char')
      if (model.pulses.length > 0) break
    }
    expect(model.pulses.length).toBeGreaterThan(0)
    expect(model.edges.length).toBeGreaterThanOrEqual(startEdges)
  })

  it('geçiş sırasında basılan tuşlar sıraya alınır ve 1 saniye içinde açılan nota düşer', () => {
    const model = createNotesModel(11)
    // İlk notu bitirip geçişi başlat.
    let guard = 0
    while (model.phase === 'open' && guard < 200) {
      model.input('char')
      guard += 1
    }
    expect(model.phase).not.toBe('open')

    // Geçiş sırasında 3 tuş bas.
    model.input('char')
    model.input('char')
    model.input('space')
    expect(model.queuedCount).toBeGreaterThanOrEqual(3)

    // 1000 ms içinde yeni not açılır ve kuyruk boşalır.
    advance((dt) => model.step(dt), 1000, 16)
    expect(model.phase).toBe('open')
    expect(model.queuedCount).toBe(0)
  })

  it('enter yeni not doğurur, 2–4 bağlantıyla bağlar ve 6 sn içinde durulur', () => {
    const model = createNotesModel(99)
    const beforeNodes = model.nodes.length
    const beforeEdges = model.edges.length

    model.input('enter')
    expect(model.nodes.length).toBe(beforeNodes + 1)
    const addedEdges = model.edges.length - beforeEdges
    expect(addedEdges).toBeGreaterThanOrEqual(2)
    expect(addedEdges).toBeLessThanOrEqual(4)
    expect(model.pulses.length).toBe(addedEdges)
    expect(model.isMoving()).toBe(true)

    advance((dt) => model.step(dt), 5500, 32)
    expect(model.isMoving()).toBe(false)
  })

  it('120 enter sonrası notlar ve kenarlar sınırlı ve tutarlıdır', () => {
    const m = createNotesModel(42)
    const initial = m.nodes.length
    const baseEdges = m.edges.length
    for (let i = 0; i < 120; i++) {
      m.input('enter')
      for (const dt of [205, 135, 170, 190]) m.step(dt)
      expect(m.nodes.length).toBeLessThanOrEqual(initial + 40)
      expect(m.edges.length).toBeLessThanOrEqual(baseEdges + 160)
    }
    expect(new Set(m.nodes.map((n) => n.title)).size).toBe(m.nodes.length)
    for (const n of m.nodes) {
      expect(m.nodes[n.id]).toBe(n)
      expect(n.degree).toBe(n.neighbors.length)
      for (const peer of n.neighbors) expect(m.nodes[peer].neighbors).toContain(n.id)
    }
    expect(new Set(m.edges.map((e) => `${e.a}:${e.b}`)).size).toBe(m.edges.length)
    advance((dt) => m.step(dt), 6000)
    expect(m.retiringNodes.length).toBe(0)
  })

  it('en az 1500 tuşluk tekrar etmeyen kurgusal içerik sunar ve tohumla deterministiktir', () => {
    const totalChars =
      NOTE_SCRIPTS.reduce((acc, s) => acc + Array.from(s.text).length, 0) +
      NEWBORN_TEMPLATES.reduce((acc, s) => acc + Array.from(s.text).length, 0)
    expect(totalChars).toBeGreaterThanOrEqual(1500)

    const a = createNotesScene(1234)
    const b = createNotesScene(1234)
    a.input('char')
    b.input('char')
    expect(a.isMoving()).toBe(b.isMoving())
  })

  it('not kartı düğüme bitişik açılır ve sol/sağ dock ile 800×500 boyutta terminalle çakışmaz', () => {
    const frames: SceneFrame[] = [
      { width: 1500, height: 860, dock: { x: 20, y: 624, width: 460, height: 216 }, now: 0 },
      { width: 1500, height: 860, dock: { x: 1020, y: 624, width: 460, height: 216 }, now: 0 },
      { width: 800, height: 500, dock: { x: 16, y: 274, width: 380, height: 210 }, now: 0 },
      { width: 800, height: 500, dock: { x: 404, y: 274, width: 380, height: 210 }, now: 0 }
    ]
    for (const frame of frames) {
      const cardR = computeCardRect(frame, frame.width * 0.36, frame.height * 0.41, false)
      const cardL = computeCardRect(frame, frame.width * 0.62, frame.height * 0.41, true)
      for (const card of [cardR, cardL]) {
        expect(overlaps(card, frame.dock)).toBe(false)
        expect(card.x).toBeGreaterThanOrEqual(0)
        expect(card.y).toBeGreaterThanOrEqual(0)
        expect(card.x + card.width).toBeLessThanOrEqual(frame.width)
        expect(card.y + card.height).toBeLessThanOrEqual(frame.height)
      }
    }
  })

  it('not açıldığında kamera ~1.7x yakınlaşır, geçişte genel görünüme çekilir', () => {
    const model = createNotesModel(21)
    expect(model.cameraZoom).toBeGreaterThanOrEqual(1.6)
    let guard = 0
    while (model.phase === 'open' && guard < 200) {
      model.input('char')
      guard += 1
    }
    advance((dt) => model.step(dt), 240, 16)
    expect(model.cameraZoom).toBeLessThan(1.35)
    advance((dt) => model.step(dt), 1600, 16)
    expect(model.phase).toBe('open')
    expect(model.cameraZoom).toBeGreaterThanOrEqual(1.6)
  })
  it('200 enter boyunca numarasız farklı başlıklar üretir ve eski uçları sabit tutar', () => {
    const m = createNotesModel(17)
    const titles = new Set<string>()
    for (let i = 0; i < 200; i++) {
      m.input('enter')
      for (const dt of [205, 135, 170, 190]) m.step(dt)
      const title = m.nodes[m.activeId].title
      expect(title).not.toMatch(/ \d+$/)
      titles.add(title)
    }
    expect(titles.size).toBe(200)
    m.input('enter')
    const retired = m.retiringNodes[0]
    expect(retired).toBeDefined()
    const endpoints = retired.endpoints.map(point => ({ ...point }))
    for (let i = 0; i < 45; i++) m.input('enter')
    expect(retired.endpoints).toEqual(endpoints)
  })

})
