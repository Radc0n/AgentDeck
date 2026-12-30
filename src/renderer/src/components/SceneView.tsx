import { useEffect, useRef } from 'react'
import {
  getActiveSceneKind,
  getScene,
  setActiveScene,
  stepScene,
  subscribeScene
} from '../scene/engine'
import { observeCaret, type Rect } from '../scene/theme'
import type { SceneKind } from '../scene/types'
import { advanceSceneTime, createSceneRenderLoop, settleSceneForStillFrame } from '../sceneRenderLoop'
import type { DockSide } from '../sceneRotation'

export const DOCK_HEIGHT = 216
const CROSS_FADE_MS = 600
interface SceneViewProps {
  kind: SceneKind
  side: DockSide
  dockWidth: number
}

/** Tek canvas; sahneler görünümden bağımsız olarak motorda saklanır. */
export function SceneView({ kind, side, dockWidth }: SceneViewProps): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    setActiveScene(kind)
  }, [kind])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d', { alpha: false })
    if (!canvas || !ctx) {
      return
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const snapshot = document.createElement('canvas')
    let previousKind = getActiveSceneKind()
    let fadeMs = CROSS_FADE_MS
    let windowVisible = true
    let visibilityRevision = 0
    let live = true
    let caretRects: Rect[] = []
    let wasResting = false
    const caretPatches = new Map<number, { rect: Rect; canvas: HTMLCanvasElement }[]>()
    const clearPatches = (): void => {
      for (const patches of caretPatches.values()) {
        for (const patch of patches) patch.canvas.width = patch.canvas.height = 0
      }
      caretPatches.clear()
    }
    const release = (): void => {
      clearPatches()
      snapshot.width = snapshot.height = 0
      getScene().releaseResources?.()
      caretRects = []
      wasResting = false
    }

    const render = (dt: number, input: boolean, elapsed: number): void => {
      const time = performance.now()
      const width = canvas.clientWidth
      const height = canvas.clientHeight
      const ratio = window.devicePixelRatio || 1
      const pixelWidth = Math.round(width * ratio)
      const pixelHeight = Math.round(height * ratio)
      const active = getActiveSceneKind()
      const changed = active !== previousKind
      if (input || changed) wasResting = false
      if (changed) {
        snapshot.width = canvas.width
        snapshot.height = canvas.height
        snapshot.getContext('2d')?.drawImage(canvas, 0, 0)
        previousKind = active
        fadeMs = reduced.matches ? CROSS_FADE_MS : 0
      }
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        wasResting = false
        canvas.width = pixelWidth
        canvas.height = pixelHeight
        fadeMs = CROSS_FADE_MS
      }
      if (!reduced.matches) {
        if (!wasResting || input || changed || getScene().isMoving()) {
          advanceSceneTime(stepScene, input ? Math.min(100, elapsed) : elapsed)
        }
        if (!changed) {
          fadeMs = Math.min(CROSS_FADE_MS, fadeMs + elapsed)
        }
      } else {
        // Geçişi göstermeden son durumunu çiz; zamanlayıcı çalışmaz.
        settleSceneForStillFrame(getScene(), input, active === 'flow')
        fadeMs = CROSS_FADE_MS
      }
      if (width > 0 && height > 0) {
        const dock = {
          x: side === 'left' ? 0 : Math.max(0, width - dockWidth),
          y: Math.max(0, height - DOCK_HEIGHT),
          width: Math.min(width, dockWidth),
          height: Math.min(height, DOCK_HEIGHT)
        }
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
        const resting = !getScene().isMoving() && fadeMs >= CROSS_FADE_MS
        if (!resting || !wasResting || input) clearPatches()
        const blink = reduced.matches ? 0 : Math.floor(time / 500) % 2
        const partial = resting && wasResting && !input
        if (partial && caretRects.length === 0) return
        ctx.save()
        if (partial) {
          ctx.setTransform(1, 0, 0, 1, 0, 0)
          ctx.beginPath()
          for (const rect of caretRects) ctx.rect(rect.x, rect.y, rect.width, rect.height)
          ctx.clip()
          ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
        }
        const patches = partial ? caretPatches.get(blink) : undefined
        if (patches) {
          ctx.setTransform(1, 0, 0, 1, 0, 0)
          for (const patch of patches) ctx.drawImage(patch.canvas, patch.rect.x, patch.rect.y)
          ctx.restore()
          return
        }
        const nextCarets: Rect[] = []
        observeCaret(ctx, resting ? rect => nextCarets.push(rect) : undefined)
        ctx.clearRect(0, 0, width, height)
        ctx.save()
        getScene().draw(ctx, {
          width,
          height,
          dock,
          now: reduced.matches ? 0 : time
        })
        ctx.restore()
        if (fadeMs < CROSS_FADE_MS && snapshot.width && snapshot.height) {
          ctx.globalAlpha = 1 - fadeMs / CROSS_FADE_MS
          ctx.drawImage(snapshot, 0, 0, width, height)
          ctx.globalAlpha = 1
        }
        // Köşede yumuşak bir karartma; bütün sahnelerde metin okunur.
        const cornerX = side === 'left' ? 0 : width
        const shade = ctx.createRadialGradient(cornerX, height, 0, cornerX, height, dock.width + 120)
        shade.addColorStop(0, 'rgba(12, 12, 12, 0.92)')
        shade.addColorStop(0.7, 'rgba(12, 12, 12, 0.65)')
        shade.addColorStop(1, 'rgba(12, 12, 12, 0)')
        ctx.fillStyle = shade
        const radius = dock.width + 120
        ctx.fillRect(side === 'left' ? 0 : Math.max(0, width - radius),
          Math.max(0, height - radius), Math.min(width, radius), Math.min(height, radius))
        observeCaret(ctx)
        ctx.restore()
        caretRects = nextCarets
        wasResting = resting
        if (resting && !caretPatches.has(blink)) {
          caretPatches.set(blink, caretRects.map(rect => {
            const patch = document.createElement('canvas')
            patch.width = rect.width
            patch.height = rect.height
            patch.getContext('2d')?.drawImage(canvas, rect.x, rect.y, rect.width, rect.height,
              0, 0, rect.width, rect.height)
            return { rect, canvas: patch }
          }))
        }
        if (fadeMs >= CROSS_FADE_MS && snapshot.width) snapshot.width = snapshot.height = 0
      }
    }
    const loop = createSceneRenderLoop({
      draw: render,
      restingFps: () => getActiveSceneKind() === 'flow' ? 12 : 30,
      foregroundMoving: () => getScene().isForegroundMoving?.() ?? false,
      isMoving: () => getScene().isMoving() || fadeMs < CROSS_FADE_MS,
      isReduced: () => reduced.matches,
      isHidden: () => !windowVisible || document.hidden,
      isFocused: () => document.hasFocus()
    })
    const wake = (): void => {
      if (!windowVisible || document.hidden) release()
      wasResting = false
      loop.wake()
    }
    const unsubscribe = subscribeScene(() => loop.input())
    const unsubscribeVisibility = window.agentdeck.onWindowVisibility((visible) => {
      visibilityRevision += 1
      windowVisible = visible
      if (!visible) release()
      wake()
    })
    const revision = visibilityRevision
    void window.agentdeck.getWindowVisibility().then((visible) => {
      if (live && revision === visibilityRevision) {
        windowVisible = visible
        wake()
      }
    }).catch(() => {})
    const observer = new ResizeObserver(wake)
    observer.observe(canvas)
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('focus', wake)
    window.addEventListener('blur', wake)
    reduced.addEventListener('change', wake)
    wake()
    return () => {
      live = false
      release()
      // Tam ekran bitmap çöp toplayıcıyı beklemesin; yeniden kurulumda ilk kare boyutu geri verir.
      canvas.width = canvas.height = 0
      unsubscribeVisibility()
      loop.dispose()
      unsubscribe()
      observer.disconnect()
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('focus', wake)
      window.removeEventListener('blur', wake)
      reduced.removeEventListener('change', wake)
    }
  }, [side, dockWidth])

  return <canvas ref={canvasRef} className="scene" aria-hidden="true" />
}
