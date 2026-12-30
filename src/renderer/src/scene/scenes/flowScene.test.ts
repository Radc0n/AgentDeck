import { describe, expect, it } from 'vitest'
import { createFlowModel } from './flowModel'
import { flowEditorRect } from './flowEditor'
import { makeFlowWorld } from './flowData'
function advance(model: ReturnType<typeof createFlowModel>, ms: number): void {
  for (let index = 0; index < ms; index += 100) model.step(Math.min(100, ms - index))
}
describe('flow work graph', () => {
  it('keeps the editor clear of either dock at supported sizes', () => {
    for (const [width, height] of [[800, 500], [1500, 860], [1900, 1000]]) {
      for (const right of [false, true]) {
        const dock = { x: right ? width - 460 : 0, y: height - 216, width: 460, height: 216 }
        for (const nodeX of [0, width / 2, width]) {
          const region = flowEditorRect({ width, height, dock, now: 0 }, nodeX, height)
          expect(region.x >= dock.x + dock.width || region.x + region.width <= dock.x || region.y + region.height <= dock.y).toBe(true)
          expect(region.x + region.width).toBeLessThanOrEqual(width)
          expect(region.y + region.height).toBeLessThanOrEqual(height)
        }
      }
    }
  })
  it('opens one fictional character per char or space with no autonomous writing', () => {
    const model = createFlowModel(73)
    for (let index = 0; index < 12; index++) {
      const old = model.editor.text, caret = model.editor.caret
      model.input(index % 2 ? 'char' : 'space')
      expect(model.editor.text.length).toBe(old.length + 1)
      expect(model.editor.caret).toBe(caret + 1)
      expect(model.reaction).toBe(1)
    }
    const old = model.editor.text
    advance(model, 120000)
    expect(model.editor.text).toBe(old)
    expect(model.phase).toBe('open')
    expect(model.isMoving()).toBe(true)
  })
  it('removes exactly one character, including existing code', () => {
    const model = createFlowModel(19)
    model.input('char')
    model.input('space')
    for (let index = 0; index < 5; index++) {
      const old = model.editor.text, caret = model.editor.caret
      model.input('backspace')
      expect(model.editor.text).toBe(old.slice(0, caret - 1) + old.slice(caret))
    }
  })
  it('enter starts a wave and work, queues travel keys for less than one second', () => {
    const model = createFlowModel(1)
    model.input('char')
    model.input('enter')
    expect(model.wave).toBe(1)
    expect(model.regions[model.node.region].stage).toBe(0)
    model.input('char')
    model.input('space')
    expect(model.pending).toBe(2)
    advance(model, 800)
    expect(model.pending).toBe(0)
    expect(model.phase).toBe('open')
    expect(model.editor.text.length).toBe(model.edit.initial.length + 2)
    expect(model.saved).toBe(1)
  })
  it('provides over 1500 scripted characters in a seeded shuffled deck', () => {
    const fromPoint = makeFlowWorld(7), toPoint = makeFlowWorld(8)
    expect(fromPoint.nodes).toHaveLength(60)
    expect(fromPoint.regions).toHaveLength(7)
    expect(fromPoint.edits.reduce((node, e) => node + e.text.length, 0)).toBeGreaterThan(1500)
    expect(fromPoint.edits).toEqual(makeFlowWorld(7).edits)
    expect(fromPoint.edits).not.toEqual(toPoint.edits)
    const model = createFlowModel(7)
    for (let index = 0; index < 1600; index++) {
      if (model.phase !== 'open') advance(model, 800)
      const length = model.editor.text.length
      model.input('char')
      expect(model.editor.text.length).toBe(length + 1)
    }
  })
  it('offers distinct multiline snippets and tiered step durations', () => {
    const model = createFlowModel(51)
    expect(new Set(model.edits.map(edit => edit.file)).size).toBeGreaterThanOrEqual(24)
    for (const edit of model.edits) {
      const finalText = edit.initial.slice(0, edit.caret) + edit.text + edit.initial.slice(edit.caret)
      expect(finalText.split('\n').length).toBeGreaterThanOrEqual(4)
      expect(finalText.split('\n').length).toBeLessThanOrEqual(8)
      expect(finalText).not.toContain('(true )')
    }
    const checkedDurations = new Set<number>()
    let sawRetry = false
    let sawSkip = false
    for (let index = 0; index < 12000; index++) {
      model.step(100)
      for (const region of model.regions) {
        if (region.stage < 0) continue
        sawRetry ||= region.failedNode >= 0
        sawSkip ||= region.skippedNode >= 0
        if (checkedDurations.has(region.duration)) continue
        checkedDurations.add(region.duration)
        const kind = region.nodes[region.stage].kind
        const [minimum, maximum] = kind === 'checks' ? [10000, 20000] : ['agent', 'file'].includes(kind) ? [20000, 50000] : [6000, 12000]
        expect(region.duration).toBeGreaterThanOrEqual(minimum)
        expect(region.duration).toBeLessThanOrEqual(maximum)
        sawRetry ||= region.failedNode >= 0
        sawSkip ||= region.skippedNode >= 0
      }
    }
    expect(sawRetry).toBe(true)
    expect(sawSkip).toBe(true)
  })
  it('reports one live activity row per running region through wakes, retries and rest', () => {
    const model = createFlowModel(8)
    for (let tick = 0; tick < 12000; tick++) {
      model.step(100)
      if (tick % 100 !== 0) continue
      if (tick % 300 === 0) model.input('enter')
      const running = model.regions.filter(region => region.stage >= 0)
      expect(model.activity).toEqual(running.map(region => ({
        region: region.name.toLowerCase(),
        step: region.nodes[region.stage].title.toLowerCase()
      })))
      expect(new Set(model.activity.map(activity => activity.region)).size).toBe(running.length)
    }
  })
  it('keeps background work calm, bounded to three regions, and alive at rest', () => {
    const model = createFlowModel(11)
    const initial = model.regions.map(region => region.stage)
    advance(model, 5000)
    initial.forEach((stage, index) => { if (stage >= 0) expect(model.regions[index].stage).toBe(stage) })
    advance(model, 60000)
    expect(model.regions.map(region => region.stage)).not.toEqual(initial)
    for (let index = 0; index < 20; index++) {
      model.input('enter')
      advance(model, 800)
      expect(model.regions.filter(region => region.stage >= 0).length).toBeLessThanOrEqual(3)
    }
    expect(model.isMoving()).toBe(true)
  })
  it('uzun düzenlemeleri dosya düğümünde açar ve çalışan bölgeyi sıfırlamaz', () => {
    const m = createFlowModel(51)
    for (let i = 0; i < m.edits.length; i++) {
      expect(m.edit.text.length).toBeGreaterThanOrEqual(12)
      expect(m.node.kind).toBe('file')
      expect(m.node.file).toBe(m.edit.file)
      const region = m.regions[m.node.region]
      if (region.stage >= 0) {
        m.step(100)
        const elapsed = region.elapsed
        m.input('enter')
        expect(region.elapsed).toBe(elapsed)
      } else m.input('enter')
      advance(m, 800)
    }
  })

})
