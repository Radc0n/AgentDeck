import { describe, expect, it } from 'vitest'
import { CODE_SCENARIOS } from './codeData'
import { createCodeModel } from './codeModel'
import { createCodeScene } from './codeScene'

describe('kod sahnesi', () => {
  it('en az 1500 tuş vuruşluk kurgusal içerik taşır', () => {
    const totalChars = CODE_SCENARIOS.reduce(
      (sum, sc) => sum + sc.hunks.reduce((hSum, h) => hSum + Array.from(h.added).length, 0),
      0
    )
    expect(totalChars).toBeGreaterThanOrEqual(1500)
  })

  it('her tuşta tek karakter yazar ve backspace tek karakter siler', () => {
    const model = createCodeModel(42)
    const paneIdx = model.focusedPane
    const before = model.panes[paneIdx].lines.map((l) => l.text).join('\n')

    model.input('char')
    const afterOne = model.panes[paneIdx].lines.map((l) => l.text).join('\n')
    expect(afterOne.length).toBeGreaterThan(before.length)

    model.input('space')
    const afterTwo = model.panes[paneIdx].lines.map((l) => l.text).join('\n')
    expect(afterTwo.length).toBeGreaterThan(afterOne.length)

    model.input('backspace')
    const afterBack = model.panes[paneIdx].lines.map((l) => l.text).join('\n')
    expect(afterBack).toBe(afterOne)
  })

  it('blok bitince odağı diğer panele geçirir ve üstten alta bağlı kalmaz', () => {
    const model = createCodeModel(7)
    const initialPane = model.focusedPane
    const firstHunk = model.scenario.hunks[0]
    const nonMonotonic = model.scenario.hunks.some(
      (h, i) => i > 0 && h.pane === model.scenario.hunks[0].pane && h.anchorLine < firstHunk.anchorLine
    )
    expect(nonMonotonic).toBe(true)

    let guard = 0
    while (model.activeHunkIndex === 0 && guard < 1200) {
      model.input('char')
      guard += 1
    }
    expect(model.activeHunkIndex).toBe(1)
    expect(model.focusedPane).not.toBe(initialPane)

    // Blok sınırında backspace bir önceki bloğa dönüp tek karakter siler.
    model.input('backspace')
    expect(model.activeHunkIndex).toBe(0)
    expect(model.focusedPane).toBe(initialPane)
  })

  it('enter ile kontroller çalışır, yeşile döner, dosya değişir ve 6 saniye içinde durur', () => {
    const model = createCodeModel(19)
    const firstId = model.scenario.id
    for (let i = 0; i < 12; i += 1) model.input('char')

    model.input('enter')
    expect(model.phase).toBe('editing')
    expect(model.acceptance).toBe(1)
    const hunk = model.scenario.hunks[model.activeHunkIndex]
    const pane = model.panes[model.focusedPane]
    for (const line of hunk.added.split('\n')) expect(pane.lines.some((l) => l.text === line)).toBe(true)
    model.input('enter')
    model.step(249)
    expect(model.phase).toBe('checks')
    model.step(1)
    expect(model.phase).toBe('checks')
    expect(model.isMoving()).toBe(true)

    // Kontrol akışı ortasında çekmece açık ve kontroller çalışır.
    for (let i = 0; i < 180; i += 1) model.step(16)
    expect(model.drawerProgress).toBeGreaterThan(0.9)
    expect(model.checks.some((c) => c.status === 'passed' || c.status === 'running')).toBe(true)

    // 6 saniye dolmadan kontrol biter, yeni dosyaya geçilir ve hareket durur.
    for (let i = 0; i < 180; i += 1) model.step(16)
    expect(model.phase).toBe('editing')
    expect(model.scenario.id).not.toBe(firstId)
    expect(model.isMoving()).toBe(false)
  })

  it('yazma durunca hareket sakin biçimde sıfırlanır ve aynı tohum aynı sırayı verir', () => {
    const a = createCodeModel(123)
    const b = createCodeModel(123)
    expect(a.scenario.id).toBe(b.scenario.id)

    const scene = createCodeScene(123)
    for (let i = 0; i < 20; i += 1) scene.input('char')
    expect(scene.isMoving()).toBe(true)
    for (let i = 0; i < 120; i += 1) scene.step(25)
    expect(scene.isMoving()).toBe(false)
  })

  it('öneri yalnızca tuşla ilerler ve ilk backspace etkisizdir', () => {
    const model = createCodeModel(42)
    const initial = model.suggestion
    model.input('backspace')
    expect(model.suggestion).toBe(initial)
    model.step(1000)
    expect(model.suggestion).toBe(initial)
    model.input('char')
    expect(model.suggestion).toBe(Array.from(initial).slice(1).join(''))
  })

  it('kabul sırasında char, space ve backspace uygulanır', () => {
    for (const key of ['char', 'space', 'backspace'] as const) {
      const m = createCodeModel(42)
      m.input('char')
      m.input('enter')
      const accepted = m.panes[m.focusedPane].lines.map((l) => l.text).join('\n')
      const count = m.totalTypedChars
      m.input(key)
      expect(m.acceptance).toBe(0)
      if (key === 'backspace') {
        expect(m.panes[m.focusedPane].lines.map((l) => l.text).join('\n')).not.toBe(accepted)
      } else expect(m.totalTypedChars).toBe(count + 1)
    }
  })

  it('farklı boyut ve dock konumlarında 11px altı yazı kullanmadan çizilir', () => {
    const fonts: string[] = []
    const ctx = new Proxy(
      {
        measureText: (t: string) => ({ width: t.length * 7 }),
        set font(v: string) { fonts.push(v) }
      },
      {
        get(target, prop) {
          if (prop in target) return target[prop as keyof typeof target]
          return () => {}
        },
        set(target, prop, value) {
          if (prop === 'font') fonts.push(String(value))
          return true
        }
      }
    ) as unknown as CanvasRenderingContext2D

    const scene = createCodeScene(5)
    for (let i = 0; i < 15; i += 1) scene.input('char')
    scene.input('enter')
    scene.step(900)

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

  it('12 benzersiz senaryo geçerli blok sınırları ve panel geçişi taşır', () => {
    expect(CODE_SCENARIOS.length).toBe(12)
    const ids = new Set(CODE_SCENARIOS.map((sc) => sc.id))
    expect(ids.size).toBe(12)

    for (const sc of CODE_SCENARIOS) {
      const treeFiles = new Set(sc.tree.filter((item) => !item.dir).map((item) => item.name))
      expect(treeFiles.has(sc.files[0].name)).toBe(true)
      expect(treeFiles.has(sc.files[1].name)).toBe(true)
      expect(sc.hunks.length).toBeGreaterThanOrEqual(4)
      expect(sc.hunks[0].pane).not.toBe(sc.hunks[1].pane)
      expect(sc.hunks[0].added.split('\n')[0].trim().length).toBeGreaterThan(0)

      const firstHunk = sc.hunks[0]
      const nonMonotonic = sc.hunks.some(
        (h, i) => i > 0 && h.pane === firstHunk.pane && h.anchorLine < firstHunk.anchorLine
      )
      expect(nonMonotonic).toBe(true)

      for (const paneIdx of [0, 1] as const) {
        const baseLen = sc.files[paneIdx].baseLines.length
        const paneHunks = sc.hunks
          .filter((h) => h.pane === paneIdx)
          .sort((a, b) => a.anchorLine - b.anchorLine)
        let prevEnd = -1
        for (const h of paneHunks) {
          expect(h.anchorLine).toBeGreaterThanOrEqual(0)
          expect(h.anchorLine + h.removedCount).toBeLessThanOrEqual(baseLen)
          expect(h.anchorLine).toBeGreaterThan(prevEnd)
          prevEnd = h.removedCount > 0 ? h.anchorLine + h.removedCount - 1 : h.anchorLine
        }
      }
    }
  })

  it('birkaç tuş sonrası enter ile tüm bloklar tekrar etmeden görülür ve aynı senaryo üst üste gelmez', () => {
    const totalHunks = CODE_SCENARIOS.reduce((sum, sc) => sum + sc.hunks.length, 0)

    for (const seed of [1, 7, 19, 42, 99]) {
      const model = createCodeModel(seed)
      const seen = new Set<string>()
      let prevScenarioId: string | null = null

      for (let stepIdx = 0; stepIdx < totalHunks; stepIdx += 1) {
        const currentId = model.scenario.id
        const hunkIdx = model.activeHunkIndex
        const key = `${currentId}:${hunkIdx}`

        expect(currentId).not.toBe(prevScenarioId)
        expect(seen.has(key)).toBe(false)
        expect(model.completedHunks).toBe(hunkIdx)
        seen.add(key)
        prevScenarioId = currentId

        model.input('char')
        model.input('char')
        model.input('space')
        model.input('char')
        model.input('enter')

        if (stepIdx % 2 === 0) {
          // Kontrollerin akıp yeni senaryoya geçmesini bekle.
          for (let t = 0; t < 240; t += 1) model.step(20)
        } else {
          // Kabul aşamasını beklemeden yeni tuşla ilerle.
          model.step(250)
          model.input('char')
        }
      }

      expect(seen.size).toBe(totalHunks)
      // Yeni döngü başında aynı senaryo üst üste gelmez ve sıfırdan başlar.
      expect(model.scenario.id).not.toBe(prevScenarioId)
      expect(model.activeHunkIndex).toBe(0)
    }
  })
})
