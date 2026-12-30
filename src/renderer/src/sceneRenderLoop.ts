import type { Scene } from './scene/types'

/** Sonsuz arka plan işi olsa bile sınırlı süre işletilir. */
export function settleSceneForStillFrame(
  scene: Pick<Scene, 'step' | 'isMoving'>,
  input: boolean,
  flow = false
): void {
  for (let i = 0; input && i < (flow ? 15 : 60) && scene.isMoving(); i++) {
    scene.step(100)
  }
}

interface SceneLoopState {
  draw: (dt: number, input: boolean, elapsed: number) => void
  isMoving: () => boolean
  isReduced: () => boolean
  isHidden: () => boolean
  isFocused: () => boolean
  restingFps?: () => number
  foregroundMoving?: () => boolean
}

export interface SceneLoopClock {
  now: () => number
  frame: (callback: FrameRequestCallback) => number
  cancelFrame: (id: number) => void
  timer: (callback: () => void, ms: number) => number
  cancelTimer: (id: number) => void
}

const browserClock: SceneLoopClock = {
  now: () => performance.now(),
  frame: (callback) => requestAnimationFrame(callback),
  cancelFrame: (id) => cancelAnimationFrame(id),
  timer: (callback, ms) => window.setTimeout(callback, ms),
  cancelTimer: (id) => window.clearTimeout(id)
}

/** Tuşlar bir karede birleşir; odaklı hareket vsync üzerinden yürür. */
export function createSceneRenderLoop(state: SceneLoopState, clock = browserClock) {
  let frame = 0
  let timer = 0
  let pendingInput = false
  let disposed = false
  let lastDraw = clock.now()
  let lastInput = lastDraw
  let targetFps = 30
  let nextDraw = lastDraw + 1000 / targetFps

  const cancel = (): void => {
    clock.cancelFrame(frame)
    clock.cancelTimer(timer)
    frame = 0
    timer = 0
  }
  const paint = (input: boolean, advance: boolean): void => {
    const time = clock.now()
    const elapsed = advance ? Math.max(0, time - lastDraw) : 0
    lastDraw = time
    state.draw(Math.min(100, elapsed), input, elapsed)
  }
  const schedule = (): void => {
    if (disposed || state.isHidden() || state.isReduced()) {
      return
    }
    if (state.isMoving() && state.isFocused()) {
      frame = clock.frame(onFrame)
    } else {
      timer = clock.timer(onTimer, state.isMoving() ? 1000 / 6 : 500)
    }
  }
  const onFrame = (): void => {
    frame = 0
    if (disposed || state.isHidden()) {
      pendingInput = false
      return
    }
    const fps = clock.now() - lastInput >= 5000 && !state.foregroundMoving?.() ? (state.restingFps?.() ?? 30) : 30
    const time = clock.now()
    if (fps !== targetFps) {
      targetFps = fps
      nextDraw = lastDraw + 1000 / fps
    }
    if (pendingInput || time >= nextDraw - 1) {
      const input = pendingInput
      pendingInput = false
      paint(input, true)
      const interval = 1000 / fps
      nextDraw = (input || time - nextDraw > interval ? time : nextDraw) + interval
    }
    schedule()
  }
  const onTimer = (): void => {
    timer = 0
    if (disposed || state.isHidden()) {
      return
    }
    paint(false, true)
    schedule()
  }
  return {
    input(): void {
      if (disposed || state.isHidden()) {
        return
      }
      lastInput = clock.now()
      pendingInput = true
      if (frame) {
        return
      }
      clock.cancelTimer(timer)
      timer = 0
      frame = clock.frame(onFrame)
    },
    wake(): void {
      cancel()
      lastDraw = clock.now()
      if (disposed || state.isHidden()) {
        pendingInput = false
        return
      }
      paint(false, false)
      nextDraw = lastDraw + 1000 / targetFps
      if (pendingInput) {
        frame = clock.frame(onFrame)
      } else {
        schedule()
      }
    },
    dispose(): void {
      disposed = true
      cancel()
    }
  }
}

/** Arka planda geçen süreyi kaybetmeden küçük adımlara böler. */
export function advanceSceneTime(step: (dt: number) => void, elapsed: number): void {
  let remaining = Math.min(1000, Math.max(0, Number.isFinite(elapsed) ? elapsed : 0))
  while (remaining > 0) {
    const dt = Math.min(100, remaining)
    step(dt)
    remaining -= dt
  }
}
