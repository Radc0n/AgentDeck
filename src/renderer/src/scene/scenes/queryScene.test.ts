import { describe, expect, it } from 'vitest'
import { QUERY_LIBRARY, QUERY_SCHEMA } from './queryData'
import { createQueryModel } from './queryModel'
import { createQueryScene } from './queryScene'

describe('sorgu ve grafik sahnesi', () => {
  it('en az 10 çeşitli sorgu, 3 grafik türü ve 1500+ karakter içerir', () => {
    expect(QUERY_LIBRARY.length).toBeGreaterThanOrEqual(10)
    const kinds = new Set(QUERY_LIBRARY.map((q) => q.chartType))
    expect(kinds.has('bar')).toBe(true)
    expect(kinds.has('line')).toBe(true)
    expect(kinds.has('hbar')).toBe(true)

    const totalChars = QUERY_LIBRARY.reduce((sum, q) => sum + Array.from(q.sql).length, 0)
    expect(totalChars).toBeGreaterThanOrEqual(1500)

    // Her sorguda tablo hücresi ile grafik değerinin tutarlılığını doğrula.
    for (const q of QUERY_LIBRARY) {
      for (const row of q.rows) {
        expect(row.cells[0]).toBe(row.label)
        const cellNum = Number(row.cells[q.metricColIndex].replace(/[^0-9.]/g, ''))
        expect(cellNum).toBeCloseTo(row.value, 2)
      }
    }
  })

  it('her tuşta tek karakter yazar ve backspace tek karakter siler', () => {
    const model = createQueryModel(11)
    expect(model.editorText.length).toBe(0)
    // Açılışta önceki sorgunun soluk sonucu ekrandadır.
    expect(model.resultStale).toBe(true)
    expect(model.result.rows.length).toBeGreaterThan(0)

    model.input('char')
    const afterOne = model.editorText
    expect(Array.from(afterOne).length).toBe(1)

    model.input('space')
    expect(Array.from(model.editorText).length).toBe(2)

    model.input('backspace')
    expect(model.editorText).toBe(afterOne)
  })

  it('yarım sorguyu enter tamamlar ve geçişten sonra tam sonucu üretir', () => {
    const model = createQueryModel(55)
    const active = model.activeQuery
    for (let i = 0; i < 24; i += 1) model.input('char')
    expect(model.editorComplete).toBe(false)

    model.input('enter')
    expect(model.editorText).toBe(active.sql)
    expect(model.running).toBe(false)
    model.step(249)
    expect(model.running).toBe(false)
    model.step(1)
    expect(model.running).toBe(true)
    expect(model.result.queryId).toBe(active.id)
    expect(model.result.rows.length).toBe(active.rows.length)
    expect(model.result.columns.length).toBe(active.columns.length)

    // Animasyon 6 saniye içinde sakinleşir.
    for (let i = 0; i < 160; i += 1) model.step(20)
    expect(model.running).toBe(false)
    expect(model.chartGrow).toBe(1)
    expect(model.isMoving()).toBe(false)
  })

  it('yeni sorgu yazılırken önceki sonuç soluk biçimde ekranda kalır', () => {
    const model = createQueryModel(99)
    const firstId = model.activeQuery.id
    let guard = 0
    while (!model.editorComplete && guard < 600) {
      model.input('char')
      guard += 1
    }

    model.input('enter')
    for (let i = 0; i < 120; i += 1) model.step(20)
    expect(model.result.queryId).toBe(firstId)
    expect(model.resultStale).toBe(false)

    // Yeni tuşla sonraki sorguya geçilir; önceki sonuç soluk kalır.
    model.input('char')
    expect(model.activeQuery.id).not.toBe(firstId)
    expect(model.result.queryId).toBe(firstId)
    expect(model.resultStale).toBe(true)

    for (let i = 0; i < 40; i += 1) model.step(20)
    expect(model.dimProgress).toBe(1)
    expect(model.isMoving()).toBe(false)
  })

  it('sahne örneği yazma sonrası 6 saniye içinde durur', () => {
    const scene = createQueryScene(2026)
    for (let i = 0; i < 30; i += 1) scene.input('char')
    expect(scene.isMoving()).toBe(true)
    for (let i = 0; i < 100; i += 1) scene.step(20)
    expect(scene.isMoving()).toBe(false)
  })

  it('öneri yalnızca tuşla ilerler ve ilk backspace etkisizdir', () => {
    const model = createQueryModel(42)
    const initial = model.suggestion
    model.input('backspace')
    expect(model.suggestion).toBe(initial)
    model.step(1000)
    expect(model.suggestion).toBe(initial)
    model.input('char')
    expect(model.suggestion).toBe(Array.from(initial).slice(1).join(''))
  })

  it('kabul sırasında ve çalışırken tuşlar kaybolmaz', () => {
    for (const key of ['char', 'space', 'backspace'] as const) {
      const m = createQueryModel(42)
      m.input('char')
      m.input('enter')
      const complete = m.editorText
      m.input(key)
      expect(m.acceptance).toBe(0)
      if (key === 'backspace') expect(m.editorText).toBe(Array.from(complete).slice(0, -1).join(''))
      else expect(Array.from(m.editorText).length).toBe(1)
    }
    const m = createQueryModel(42)
    m.input('enter')
    m.step(250)
    const before = m.editorText
    m.input('backspace')
    expect(m.editorText).toBe(Array.from(before).slice(0, -1).join(''))
    expect(m.running).toBe(false)
  })

  it('farklı boyut ve dock konumlarında 11px altı yazı kullanmadan çizilir', () => {
    const fonts: string[] = []
    const ctx = new Proxy(
      {
        measureText: (t: string) => ({ width: t.length * 7 })
      },
      {
        get(target, prop) {
          if (prop in target) return target[prop as keyof typeof target]
          return () => {}
        },
        set(_target, prop, value) {
          if (prop === 'font') fonts.push(String(value))
          return true
        }
      }
    ) as unknown as CanvasRenderingContext2D

    const scene = createQueryScene(17)
    for (let i = 0; i < 25; i += 1) scene.input('char')
    scene.input('enter')
    scene.step(1200)

    const frames = [
      { width: 1500, height: 860, dock: { x: 0, y: 644, width: 460, height: 216 }, now: 100 },
      { width: 1500, height: 860, dock: { x: 1040, y: 644, width: 460, height: 216 }, now: 100 },
      { width: 800, height: 500, dock: { x: 0, y: 284, width: 460, height: 216 }, now: 100 },
      { width: 800, height: 500, dock: { x: 340, y: 284, width: 460, height: 216 }, now: 100 }
    ]
    for (const frame of frames) {
      expect(() => scene.draw(ctx, frame)).not.toThrow()
    }
    for (const font of fonts) {
      const match = /(\d+(?:\.\d+)?)px/.exec(font)
      if (match) expect(Number(match[1])).toBeGreaterThanOrEqual(11)
    }
  })

  it('24 benzersiz sorguda satırlar sütunlarla ve şema tablolarıyla birebir uyuşur', () => {
    expect(QUERY_LIBRARY.length).toBe(24)
    const ids = new Set(QUERY_LIBRARY.map((q) => q.id))
    expect(ids.size).toBe(24)

    const schemaTables = new Set(QUERY_SCHEMA.map((t) => t.name))
    const chartCounts = { bar: 0, line: 0, hbar: 0 }

    for (const q of QUERY_LIBRARY) {
      chartCounts[q.chartType] += 1
      expect(q.tables.length).toBeGreaterThan(0)
      for (const table of q.tables) {
        expect(schemaTables.has(table)).toBe(true)
      }
      expect(q.columns.length).toBeGreaterThanOrEqual(2)
      expect(q.metricColIndex).toBeGreaterThanOrEqual(1)
      expect(q.metricColIndex).toBeLessThan(q.columns.length)
      expect(q.rows.length).toBeGreaterThanOrEqual(3)

      for (const row of q.rows) {
        expect(row.cells.length).toBe(q.columns.length)
        expect(row.cells[0]).toBe(row.label)
        const cellNum = Number(row.cells[q.metricColIndex].replace(/[^0-9.]/g, ''))
        expect(cellNum).toBeCloseTo(row.value, 2)
      }
    }

    expect(chartCounts.bar).toBeGreaterThanOrEqual(6)
    expect(chartCounts.line).toBeGreaterThanOrEqual(6)
    expect(chartCounts.hbar).toBeGreaterThanOrEqual(6)
  })

  it('birkaç tuş sonrası enter ile tüm sorgular tekrar etmeden görülür ve aynı sorgu üst üste gelmez', () => {
    for (const seed of [3, 11, 42, 55, 99]) {
      const model = createQueryModel(seed)
      const round1 = new Set<string>()
      const round2 = new Set<string>()
      let prevId: string | null = null

      for (let i = 0; i < QUERY_LIBRARY.length * 2; i += 1) {
        const currentId = model.activeQuery.id
        expect(currentId).not.toBe(prevId)

        if (i < QUERY_LIBRARY.length) {
          expect(round1.has(currentId)).toBe(false)
          round1.add(currentId)
        } else {
          expect(round2.has(currentId)).toBe(false)
          round2.add(currentId)
        }
        prevId = currentId

        model.input('char')
        model.input('char')
        model.input('space')
        model.input('char')
        model.input('enter')
        model.step(250)
        expect(model.result.queryId).toBe(currentId)
        // Yeni tuş bir sonraki sorguya geçer.
        model.input('char')
      }

      expect(round1.size).toBe(QUERY_LIBRARY.length)
      expect(round2.size).toBe(QUERY_LIBRARY.length)
    }

    // Aynı tohum deterministik olarak aynı sırayı üretir.
    const a = createQueryModel(77)
    const b = createQueryModel(77)
    for (let i = 0; i < QUERY_LIBRARY.length + 3; i += 1) {
      expect(a.activeQuery.id).toBe(b.activeQuery.id)
      a.input('char')
      a.input('enter')
      a.step(250)
      a.input('char')
      b.input('char')
      b.input('enter')
      b.step(250)
      b.input('char')
    }
  })
})
