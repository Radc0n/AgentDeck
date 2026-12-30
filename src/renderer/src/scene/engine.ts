import { SCENES, type SceneRegistration } from './registry'
import type { Scene, SceneInput, SceneKind } from './types'

/** Ayrı motor yalnızca test/önizleme içindir; uygulama tek örneği kullanır. */
export function createSceneEngine(entries: readonly SceneRegistration[] = SCENES) {
  const instances = new Map<SceneKind, Scene>()
  let typed = false
  const listeners = new Set<() => void>()
  let active: SceneKind = entries[0]?.kind ?? 'flow'

  const notify = (): void => {
    listeners.forEach((listener) => listener())
  }
  const getScene = (kind: SceneKind = active): Scene => {
    const existing = instances.get(kind)
    if (existing) {
      return existing
    }
    const index = entries.findIndex((entry) => entry.kind === kind)
    if (index < 0) {
      throw new Error('Bilinmeyen sahne')
    }
    const scene = entries[index].create(0x5ce000 + index)
    instances.set(kind, scene)
    return scene
  }

  return {
    getScene,
    getActiveSceneKind: (): SceneKind => active,
    setActiveScene(kind: SceneKind): void {
      getScene(kind)
      if (active === kind) {
        return
      }
      instances.get(active)?.releaseResources?.()
      active = kind
      notify()
    },
    sendSceneInput(kind: SceneInput): boolean {
      // Çalışma zamanında da gerçek tuş metnini reddet.
      if (kind !== 'char' && kind !== 'space' && kind !== 'backspace' && kind !== 'enter') {
        return false
      }
      if (kind === 'enter' && !typed) {
        return false
      }
      if (kind === 'char' || kind === 'space') {
        typed = true
      }
      if (kind === 'enter') {
        typed = false
      }
      getScene().input(kind)
      notify()
      return true
    },
    stepScene(dtMs: number): void {
      getScene().step(Number.isFinite(dtMs) ? Math.max(0, Math.min(100, dtMs)) : 0)
    },
    subscribeScene(listener: () => void): () => void {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    }
  }
}

/** Board, proje ve görünüm değişimleri bu belleği sıfırlamaz. */
const sceneEngine = createSceneEngine()
export const {
  getScene,
  getActiveSceneKind,
  setActiveScene,
  sendSceneInput,
  stepScene,
  subscribeScene
} = sceneEngine
