import { describe, expect, it, vi } from 'vitest'
import {
  advanceSceneTime,
  createSceneRenderLoop,
  settleSceneForStillFrame,
  type SceneLoopClock
} from './sceneRenderLoop'
function setup() {
  let time = 0
  let id = 0
  const frames = new Map<number, FrameRequestCallback>()
  const timers = new Map<number, {
    callback: () => void
    ms: number
  }>()
  const state = {
    draw: vi.fn(), isMoving: () => true, isReduced: () => false,
    isHidden: () => false, isFocused: () => true, restingFps: () => 30
  }
  const clock: SceneLoopClock = {
    now: () => time,
    frame: (callback) => {
      frames.set(++id, callback)
      return id
    },
    cancelFrame: (key) => {
      frames.delete(key)
    },
    timer: (callback, ms) => {
      timers.set(++id, {
        callback,
        ms
      })
      return id
    },
    cancelTimer: (key) => {
      timers.delete(key)
    }
  }
  const loop = createSceneRenderLoop(state, clock)
  const tick = (ms: number): void => {
    time += ms
    const callbacks = [...frames.values()]
    frames.clear()
    callbacks.forEach((callback) => callback(time))
  }
  return {
    loop,
    state,
    frames,
    timers,
    tick
  }
}
describe('sahne kare döngüsü', () => {
  it('75 Hz ekranda hareketi 30 fps tutar ve tuşu sonraki karede gösterir', () => {
    const { loop, state, tick } = setup()
    loop.wake()
    state.draw.mockClear()
    for (let i = 0; i < 375; i++) tick(1000 / 75)
    expect(state.draw.mock.calls.length).toBeGreaterThanOrEqual(149)
    expect(state.draw.mock.calls.length).toBeLessThanOrEqual(151)
    state.draw.mockClear()
    loop.input()
    tick(1000 / 75)
    expect(state.draw).toHaveBeenCalledOnce()
    expect(state.draw.mock.calls[0][1]).toBe(true)
  })
  it('yeniden boyutlandırma bekleyen girdiyi silmez; kapatma karesini iptal eder', () => {
    const { loop, state, tick, frames, timers } = setup()
    state.isReduced = () => true
    loop.input()
    loop.wake()
    expect(state.draw).toHaveBeenLastCalledWith(0, false, 0)
    tick(16)
    expect(state.draw.mock.calls.at(-1)?.[1]).toBe(true)
    loop.input()
    loop.dispose()
    expect(frames.size + timers.size).toBe(0)
  })
  it('beş saniye sonra 20 fps olur, girdide 30 fps geri gelir', () => {
    const { loop, state, tick } = setup()
    state.restingFps = () => 20
    loop.wake()
    tick(5000)
    state.draw.mockClear()
    for (let i = 0; i < 60; i++) tick(1000 / 60)
    expect(state.draw.mock.calls.length).toBeGreaterThanOrEqual(19)
    expect(state.draw.mock.calls.length).toBeLessThanOrEqual(21)
    loop.input()
    tick(16)
    state.draw.mockClear()
    for (let i = 0; i < 60; i++) tick(1000 / 60)
    expect(state.draw.mock.calls.length).toBeGreaterThanOrEqual(29)
    expect(state.draw.mock.calls.length).toBeLessThanOrEqual(31)
  })
  it('arka plan süresini kaybetmeden böler ve uzun duraklamayı sınırlar', () => {
    const step = vi.fn()
    advanceSceneTime(step, 167)
    expect(step.mock.calls.flat()).toEqual([100, 67])
    step.mockClear()
    advanceSceneTime(step, 10000)
    expect(step.mock.calls.flat().reduce((a, b) => a + b, 0)).toBe(1000)
  })
  it('flow dışındaki azaltılmış hareketi altı saniyeye tamamlar', () => {
    const step = vi.fn()
    settleSceneForStillFrame({ step, isMoving: () => true }, true)
    expect(step).toHaveBeenCalledTimes(60)
  })
  it('sonsuz hareketi 1500 ms ile sınırlar, dış olaylarda hiç ilerletmez', () => {
    const scene = {
      step: vi.fn(),
      isMoving: () => true
    }
    settleSceneForStillFrame(scene, false)
    expect(scene.step).not.toHaveBeenCalled()
    settleSceneForStillFrame(scene, true, true)
    expect(scene.step).toHaveBeenCalledTimes(15)
    expect(scene.step.mock.calls.flat().reduce((sum, dt) => sum + dt, 0)).toBe(1500)
  })
  it('tuş işleyicisinde çizmez, ardışık girdileri sonraki karede birleştirir', () => {
    const { loop, state, tick, frames } = setup()
    loop.input()
    loop.input()
    loop.input()
    expect(state.draw).not.toHaveBeenCalled()
    expect(frames.size).toBe(1)
    tick(16.67)
    expect(state.draw).toHaveBeenCalledTimes(1)
    expect(state.draw.mock.calls[0][1]).toBe(true)
  })
  it('60 Hz üzerinde yaklaşık 30 fps çizer ve durunca zamanlayıcıya geçer', () => {
    const { loop, state, tick, timers } = setup()
    loop.wake()
    for (let i = 0; i < 60; i++) {
      tick(1000 / 60)
    }
    expect(state.draw.mock.calls.length).toBeGreaterThanOrEqual(30)
    expect(state.draw.mock.calls.length).toBeLessThanOrEqual(32)
    state.isMoving = () => false
    tick(34)
    expect([...timers.values()][0].ms).toBe(500)
  })
  it('odaksız hareketi 6 fps ile yürütür; gizliyken çizmez', () => {
    const { loop, state, timers, tick } = setup()
    state.isFocused = () => false
    loop.wake()
    expect([...timers.values()][0].ms).toBeCloseTo(1000 / 6)
    state.isHidden = () => true
    loop.wake()
    state.draw.mockClear()
    loop.input()
    tick(5000)
    expect(state.draw).not.toHaveBeenCalled()
  })
  it('uzun aradan dönüşte sıçramaz; yeniden çizim girdi sayılmaz', () => {
    const { loop, state, tick } = setup()
    tick(5000)
    loop.wake()
    expect(state.draw).toHaveBeenLastCalledWith(0, false, 0)
    loop.input()
    tick(5000)
    expect(state.draw).toHaveBeenLastCalledWith(100, true, 5000)
  })
  it('azaltılmış harekette yalnızca girdiye bir kare ayırır ve temizler', () => {
    const { loop, state, tick, frames, timers } = setup()
    state.isReduced = () => true
    loop.wake()
    expect(frames.size + timers.size).toBe(0)
    state.draw.mockClear()
    loop.input()
    tick(16)
    expect(state.draw).toHaveBeenCalledTimes(1)
    expect(state.draw.mock.calls[0][1]).toBe(true)
    loop.input()
    loop.dispose()
    tick(16)
    expect(state.draw).toHaveBeenCalledTimes(1)
  })
})
