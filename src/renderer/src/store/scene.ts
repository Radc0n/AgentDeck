import { create } from 'zustand'
import { SCENES } from '../scene/registry'
import type { SceneKind } from '../scene/types'
import { mixedSceneKind, type DockSide } from '../sceneRotation'
const STORAGE_KEY = 'agentdeck.scene'
interface ScenePrefs {
  mixed: boolean
  kind: SceneKind
  side: DockSide
}

const DEFAULT_PREFS: ScenePrefs = {
  kind: 'flow',
  side: 'left',
  mixed: false
}

/** Bozuk ya da eski kayıt ayarı düşürmesin: tanınmayan her alan varsayılana döner. */
export function parseScenePrefs(raw: string | null): ScenePrefs {
  if (!raw) {
    return DEFAULT_PREFS
  }
  try {
    const value = JSON.parse(raw) as Partial<Record<keyof ScenePrefs, unknown>> | null
    return {
      kind: SCENES.find((entry) => entry.kind === value?.kind)?.kind ?? 'flow',
      mixed: value?.mixed === true,
      side: value?.side === 'right' ? 'right' : 'left'
    }
  } catch {
    return DEFAULT_PREFS
  }
}
function loadPrefs(): ScenePrefs {
  try {
    return parseScenePrefs(window.localStorage.getItem(STORAGE_KEY))
  } catch {
    return DEFAULT_PREFS
  }
}

interface SceneStoreState extends ScenePrefs {
  /** Kaydedilmez: sahne yalnızca elle açılınca çalışır, uygulama hep terminallerle başlar */
  enabled: boolean
  /** Cevap okumak için terminal geçici olarak büyütüldü mü (kaydedilmez) */
  enlarged: boolean
  lastChangedAt: number
  setMixed: (mixed: boolean) => void
  onSceneEnter: (now?: number) => void
  setEnabled: (enabled: boolean) => void
  setKind: (kind: SceneKind) => void
  setSide: (side: DockSide) => void
  toggleEnlarged: () => void
}

/** Sahne modu projeye değil pencereye aittir; bütün projelerde aynı ayar geçerlidir. */
export const useSceneStore = create<SceneStoreState>((set, get) => {
  const update = (patch: Partial<ScenePrefs & {
    enabled: boolean
    enlarged: boolean
    lastChangedAt: number
  }>): void => {
    set(patch)
    const { kind, side, mixed } = get()
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
        kind,
        side,
        mixed
      }))
    } catch {
      // Kaydedilemezse ayar bu oturum boyunca geçerli kalır.
    }
  }

  return {
    ...loadPrefs(),
    enabled: false,
    enlarged: false,
    lastChangedAt: Date.now(),
    setMixed: (mixed) => update({ mixed, ...(mixed && !get().mixed ? { lastChangedAt: Date.now() } : {}) }),
    onSceneEnter: (now = Date.now()) => {
      const state = get()
      const kind = mixedSceneKind(state.kind, state.mixed, state.lastChangedAt, now)
      if (kind !== state.kind) {
        update({
          kind,
          lastChangedAt: now
        })
      }
    },
    setEnabled: (enabled) => update({
      enabled,
      enlarged: false
    }),
    setKind: (kind) => update({
      kind,
      lastChangedAt: Date.now()
    }),
    setSide: (side) => update({ side }),
    toggleEnlarged: () => set((state) => ({ enlarged: !state.enlarged }))
  }
})
