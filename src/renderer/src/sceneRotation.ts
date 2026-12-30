import { SCENES } from './scene/registry'
import type { SceneKind } from './scene/types'

export const SCENE_ROTATION_MS = 10 * 60 * 1000
export type DockSide = 'left' | 'right'

export function nextSceneKind(kind: SceneKind): SceneKind {
  return SCENES[(SCENES.findIndex((entry) => entry.kind === kind) + 1) % SCENES.length].kind
}

/** Zaman tek başına sahneyi değiştirmez. */
export function mixedSceneKind(
  kind: SceneKind,
  mixed: boolean,
  lastChangedAt: number,
  now: number,
  random = Math.random
): SceneKind {
  if (!mixed || now - lastChangedAt < SCENE_ROTATION_MS) {
    return kind
  }
  const others = SCENES.filter((entry) => entry.kind !== kind)
  return others[Math.min(others.length - 1, Math.max(0, Math.floor(random() * others.length)))].kind
}
