import { describe, expect, it, vi } from 'vitest'
import { createSceneEngine, getScene } from './engine'
import { SCENES, type SceneRegistration } from './registry'
import type { Scene, SceneInput } from './types'

function setup() {
  const scenes = new Map<string, Scene>()
  const entries: SceneRegistration[] = SCENES.map((entry) => ({
    ...entry,
    create: vi.fn(() => {
      const scene: Scene = { input: vi.fn(), step: vi.fn(), draw: vi.fn(), isMoving: () => false }
      scenes.set(entry.kind, scene)
      return scene
    })
  }))
  return { engine: createSceneEngine(entries), scenes, entries }
}

describe('sahne motoru', () => {
  it('sahne değişiminde bitmap kaynaklarını bırakır ve modeli korur', () => {
    const { engine } = setup()
    const flow = engine.getScene()
    flow.releaseResources = vi.fn()
    engine.setActiveScene('flow')
    expect(flow.releaseResources).not.toHaveBeenCalled()
    engine.setActiveScene('notes')
    expect(flow.releaseResources).toHaveBeenCalledOnce()
    engine.setActiveScene('flow')
    expect(engine.getScene()).toBe(flow)
  })
  it('enter kabulünü bildirir ve tür dışındaki veriyi reddeder', () => {
    const { engine } = setup()
    const scene = engine.getScene()
    expect(engine.sendSceneInput('enter')).toBe(false)
    expect(engine.sendSceneInput('örnek metin' as SceneInput)).toBe(false)
    expect(scene.input).not.toHaveBeenCalled()
    expect(engine.sendSceneInput('char')).toBe(true)
    expect(engine.sendSceneInput('enter')).toBe(true)
    expect(engine.sendSceneInput('enter')).toBe(false)
  })
  it('her sahneyi bir kez üretir ve geri dönüldüğünde aynı örneği verir', () => {
    const { engine, entries } = setup()
    const flow = engine.getScene()
    engine.setActiveScene('code')
    engine.sendSceneInput('char')
    engine.setActiveScene('flow')
    expect(engine.getScene()).toBe(flow)
    expect(entries[0].create).toHaveBeenCalledTimes(1)
    expect(getScene('flow')).toBe(getScene('flow'))
  })

  it('boş enter tuşlarını süzer ve kabul edilen girdide hemen haber verir', () => {
    const { engine } = setup()
    const scene = engine.getScene()
    const listener = vi.fn()
    const unsubscribe = engine.subscribeScene(listener)
    engine.sendSceneInput('enter')
    engine.sendSceneInput('backspace')
    engine.sendSceneInput('char')
    engine.sendSceneInput('backspace')
    engine.sendSceneInput('enter')
    engine.sendSceneInput('enter')
    expect(vi.mocked(scene.input).mock.calls.flat()).toEqual(['backspace', 'char', 'backspace', 'enter'])
    expect(listener).toHaveBeenCalledTimes(4)
    unsubscribe()
    engine.sendSceneInput('space')
    engine.sendSceneInput('enter')
    expect(listener).toHaveBeenCalledTimes(4)
    expect(scene.input).toHaveBeenLastCalledWith('enter')
  })

  it('yazı bayrağını sahneler arasında paylaşır ve enter ile temizler', () => {
    const { engine } = setup()
    const listener = vi.fn()
    engine.subscribeScene(listener)
    engine.sendSceneInput('space')
    engine.setActiveScene('code')
    const code = engine.getScene()
    engine.sendSceneInput('enter')
    expect(code.input).toHaveBeenLastCalledWith('enter')
    engine.setActiveScene('flow')
    engine.sendSceneInput('enter')
    expect(engine.getScene().input).toHaveBeenCalledTimes(1)
    expect(listener).toHaveBeenCalledTimes(4)
  })

  it('süreyi 0–100 ms aralığına sınırlar, yalnızca etkin sahneyi işletir', () => {
    const { engine } = setup()
    const flow = engine.getScene('flow')
    const code = engine.getScene('code')
    for (const dt of [-5, 16, 5000, NaN, Infinity]) engine.stepScene(dt)
    expect(vi.mocked(flow.step).mock.calls.flat()).toEqual([0, 16, 100, 0, 0])
    expect(code.step).not.toHaveBeenCalled()
  })

  it('kayıt sırası, etiketler ve yedi fabrika hazırdır', () => {
    expect(SCENES.map(({ kind, label }) => [kind, label])).toEqual([
      ['flow', 'İş akışı'], ['code', 'Kod'], ['query', 'Sorgu ve grafik'],
      ['constellation', 'Takımyıldız'], ['notes', 'Not ağı'],
      ['world', 'Dünya trafiği'], ['canvas', 'Tasarım tuvali']
    ])
    for (const { create } of SCENES) expect(typeof create(1).isMoving()).toBe('boolean')
  })
})
