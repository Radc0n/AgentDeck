import { describe, expect, it } from 'vitest'
import { computeFieldRects, SCREEN_BLUEPRINTS } from './canvasData'
import { FRAME_GAP, createCanvasModel } from './canvasModel'

describe('canvasScene', () => {
  it('en az 1500 tuş vuruşluk benzersiz içerik ve en az 5 farklı yerleşim sunar', () => {
    const totalChars = SCREEN_BLUEPRINTS.reduce(
      (sum, bp) => sum + bp.fields.reduce((s, f) => s + Array.from(f.text).length, 0),
      0
    )
    expect(totalChars).toBeGreaterThanOrEqual(1500)

    const archetypes = new Set(SCREEN_BLUEPRINTS.map((bp) => bp.archetype))
    expect(archetypes.size).toBeGreaterThanOrEqual(5)

    for (const bp of SCREEN_BLUEPRINTS) {
      expect(computeFieldRects(bp).length).toBe(bp.fields.length)
    }
  })

  it('her char/space tam bir karakter yazar ve backspace tam bir karakter siler', () => {
    const m = createCanvasModel(17)
    expect(m.isMoving()).toBe(false)
    const field = m.getActiveField()
    expect(field.typist.text).toBe('')

    m.input('char')
    expect(Array.from(field.typist.text).length).toBe(1)

    m.input('space')
    expect(Array.from(field.typist.text).length).toBe(2)

    m.input('backspace')
    expect(Array.from(field.typist.text).length).toBe(1)
  })

  it('alan geçişinde basılan tuşları kuyruklar ve 1 sn içinde uygular', () => {
    const m = createCanvasModel(31)
    const first = m.getActiveField()
    const needed = Array.from(first.targetText).length
    for (let i = 0; i < needed; i++) m.input('char')
    expect(first.typist.complete).toBe(true)
    expect(m.focusProgress).toBeLessThan(1)

    const nextField = m.getActiveField()
    m.input('char')
    m.input('char')
    m.input('char')
    expect(m.queuedChars).toBe(3)

    for (let t = 0; t < 800; t += 40) m.step(40)
    expect(m.queuedChars).toBe(0)
    expect(Array.from(nextField.typist.text).length).toBe(3)
  })

  it('enter mevcut bileşeni tamamlar ve yanına yeni çerçeve ekler', () => {
    const m = createCanvasModel(55)
    const beforeFrames = m.frames.length
    const prevField = m.getActiveField()
    m.input('char')
    m.input('enter')

    expect(prevField.typist.complete).toBe(true)
    expect(m.frames.length).toBe(beforeFrames + 1)
    expect(m.activeFrameIndex).toBe(1)
    expect(m.isMoving()).toBe(true)
  })

  it('100 istemde en fazla iki çerçeve geçer ve 12 çerçevede kalır', () => {
    const m = createCanvasModel(42)
    for (let prompt = 0; prompt < 100; prompt++) {
      for (let i = 0; i < 120; i++) {
        const x = m.getActiveFrame().x
        m.input('char')
        m.step(140)
        expect(Math.abs(m.getActiveFrame().x - x)).toBeLessThanOrEqual(2 * (m.getActiveFrame().width + FRAME_GAP))
      }
      const before = m.getActiveFrame().x
      m.input('enter')
      m.step(800)
      expect(Math.abs(m.getActiveFrame().x - before)).toBeLessThanOrEqual(2 * (m.getActiveFrame().width + FRAME_GAP))
      expect(m.frames.length).toBeLessThanOrEqual(12)
      expect(new Set(m.frames.map((f) => f.code)).size).toBe(m.frames.length)
      m.frames.forEach((f, i) => expect(f.index).toBe(i))
    }
  })

  it('yazım durunca hareketler 6 sn içinde durur', () => {
    const m = createCanvasModel(88)
    for (let i = 0; i < 12; i++) m.input('char')
    m.input('enter')
    expect(m.isMoving()).toBe(true)

    for (let t = 0; t < 6000; t += 50) m.step(50)
    expect(m.isMoving()).toBe(false)

    for (let t = 0; t < 2000; t += 50) m.step(50)
    expect(m.isMoving()).toBe(false)
  })
  it('99 üstü numaralarda çerçeve boyutları ve aralıkları korunur', () => {
    const m = createCanvasModel(42)
    const width = m.getActiveFrame().width
    for (let i = 0; i < 120; i++) {
      m.input('enter')
      m.step(800)
    }
    expect(m.frames.some(frame => Number(frame.code) > 99)).toBe(true)
    m.frames.forEach((frame, i) => {
      expect(frame.width).toBe(width)
      if (i) expect(frame.x - m.frames[i - 1].x).toBe(width + FRAME_GAP)
    })
  })

})
