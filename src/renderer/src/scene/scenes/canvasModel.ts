import { clamp, easeOutCubic, lerp, seededRandom, type Rect } from '../theme'
import { createTypist, type Typist } from '../typist'
import type { SceneInput } from '../types'
import {
  buildBlueprintDeck, computeFieldRects, FRAME_GAP, FRAME_H, FRAME_W, variantLabel,
  type FieldKind, type RoleId, type ScreenBlueprint
} from './canvasData'

export { FRAME_GAP, FRAME_H, FRAME_W }

export interface FieldInstance {
  readonly id: string
  readonly label: string
  readonly kind: FieldKind
  readonly role: 'design' | 'copy'
  readonly targetText: string
  readonly meta?: string
  readonly centered?: boolean
  readonly rect: Rect // Çerçeve içi yerel koordinatlar.
  readonly typist: Typist
}

export interface CanvasArtboard {
  index: number
  readonly code: string
  readonly blueprint: ScreenBlueprint
  readonly variant: string
  x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly fields: readonly FieldInstance[]
  enterProgress: number // 0..1 sakin giriş animasyonu.
}

export interface CanvasRole {
  readonly role: RoleId
  readonly label: string
  readonly color: string
}

/** Araç çubuğundaki sabit ekip; tahtada gezen imleçleri yoktur. */
export const CANVAS_ROLES: Record<RoleId, CanvasRole> = {
  design: { role: 'design', label: 'design', color: '#7aa7ff' },
  copy: { role: 'copy', label: 'copy', color: '#7cc98f' },
  ux: { role: 'ux', label: 'ux', color: '#c49bff' }
}

export interface CanvasModel {
  readonly frames: CanvasArtboard[]
  activeRole: 'design' | 'copy'
  activeFrameIndex: number
  activeFieldIndex: number
  queuedChars: number
  /** Yeni seçimin belirme oranı (0..1); 1 olunca yazı kabul edilir. */
  focusProgress: number
  cameraX: number
  cameraFromX: number
  cameraToX: number
  cameraT: number
  cameraDurationMs: number
  clickPulse: number // Seçim tıklama halkası (0..1 -> 0).
  totalTypedChars: number
  input(kind: SceneInput): void
  step(dtMs: number): void
  isMoving(): boolean
  getActiveFrame(): CanvasArtboard
  getActiveField(): FieldInstance
}

export function createCanvasModel(seed: number): CanvasModel {
  const deck = buildBlueprintDeck(seed)
  const rand = seededRandom(seed ^ 0x77b219)
  let deckCursor = 0
  let cycle = 0
  let serial = 0

  const frames: CanvasArtboard[] = []

  function spawnFrame(prefillCount: number, immediate: boolean, insertAt = frames.length): CanvasArtboard {
    const bp = deck[deckCursor % deck.length]
    const index = insertAt
    serial += 1
    deckCursor += 1
    if (deckCursor % deck.length === 0) cycle += 1
    const variant = index < deck.length ? bp.badge : `${bp.badge} · ${variantLabel(cycle)}`
    const x = index > 0 ? frames[index - 1].x + FRAME_W + FRAME_GAP : 0
    const y = index % 2 === 0 ? 0 : 14
    const rects = computeFieldRects(bp)
    const fields: FieldInstance[] = bp.fields.map((spec, fi) => {
      const typist = createTypist([spec.text])
      if (fi < prefillCount) {
        const len = Array.from(spec.text).length
        for (let k = 0; k < len; k++) typist.input('char')
      }
      return {
        id: spec.id,
        label: spec.label,
        kind: spec.kind,
        role: spec.role,
        targetText: spec.text,
        meta: spec.meta,
        centered: spec.centered,
        rect: rects[fi],
        typist
      }
    })
    const artboard: CanvasArtboard = {
      index,
      code: String(serial).padStart(2, '0'),
      blueprint: bp,
      variant,
      x,
      y,
      width: FRAME_W,
      height: FRAME_H,
      fields,
      enterProgress: immediate ? 1 : 0.02
    }
    for (let i = insertAt; i < frames.length; i++) {
      frames[i].index += 1
      frames[i].x += FRAME_W + FRAME_GAP
    }
    if (!immediate) {
      for (const h of editHistory) {
        if (h.frameIndex >= insertAt) h.frameIndex += 1
      }
    }
    frames.splice(insertAt, 0, artboard)
    return artboard
  }

  // Başlangıçta tahta dolu ve gerçekçi görünür: 3 farklı yerleşimli çerçeve.
  spawnFrame(2, true)
  spawnFrame(2, true)
  spawnFrame(0, true)

  const initialFrame = frames[0]
  const initialFieldIndex = Math.min(2, initialFrame.fields.length - 1)
  const initialField = initialFrame.fields[initialFieldIndex]

  // Önceki düzenleme geçmişi (geri alma için).
  const editHistory: { frameIndex: number; fieldIndex: number }[] = []

  let focusDurationMs = 420
  const initialCamX = frames[0].x + FRAME_W + FRAME_GAP * 0.5

  const state: CanvasModel = {
    frames,
    activeRole: initialField.role,
    activeFrameIndex: 0,
    activeFieldIndex: initialFieldIndex,
    queuedChars: 0,
    focusProgress: 1,
    cameraX: initialCamX,
    cameraFromX: initialCamX,
    cameraToX: initialCamX,
    cameraT: 1,
    cameraDurationMs: 780,
    clickPulse: 0,
    totalTypedChars: 0,
    input,
    step,
    isMoving,
    getActiveFrame: () => frames[state.activeFrameIndex],
    getActiveField: () => frames[state.activeFrameIndex].fields[state.activeFieldIndex]
  }

  function trimFrames(): void {
    while (frames.length > 12) {
      if (state.activeFrameIndex > 2) {
        frames.shift()
        state.activeFrameIndex -= 1
        for (const h of editHistory) h.frameIndex -= 1
      } else {
        frames.pop()
      }
      for (let i = editHistory.length - 1; i >= 0; i--) {
        if (editHistory[i].frameIndex < 0 || editHistory[i].frameIndex >= frames.length) editHistory.splice(i, 1)
      }
      frames.forEach((f, i) => { f.index = i })
    }
  }

  function glideCameraTo(frameIdx: number): void {
    const f = frames[frameIdx]
    // Tahtanın iki yarısını da dengeli doldur: ilk/son çerçevede komşu çiftini ortala.
    let targetX: number
    if (frameIdx === 0 && frames.length >= 2) {
      targetX = f.x + FRAME_W + FRAME_GAP * 0.5
    } else if (frameIdx === frames.length - 1 && frames.length >= 2) {
      targetX = f.x - FRAME_GAP * 0.5
    } else {
      targetX = f.x + FRAME_W * 0.5
    }
    if (Math.abs(targetX - state.cameraToX) < 4) return
    state.cameraFromX = state.cameraX
    state.cameraToX = targetX
    state.cameraT = 0
    state.cameraDurationMs = 760
  }

  function focusField(frameIdx: number, fieldIdx: number, immediate = false): void {
    const targetField = frames[frameIdx].fields[fieldIdx]
    state.activeFrameIndex = frameIdx
    state.activeFieldIndex = fieldIdx
    state.activeRole = targetField.role

    if (immediate) {
      state.focusProgress = 1
      state.clickPulse = 1
    } else {
      state.focusProgress = 0.04
      focusDurationMs = targetField.kind === 'prop' ? 480 : 420
    }
    glideCameraTo(frameIdx)
    trimFrames()
  }

  function pickNextTarget(): { frameIndex: number; fieldIndex: number } {
    const curFrame = frames[state.activeFrameIndex]
    const curRemaining = curFrame.fields
      .map((f, idx) => ({ idx, done: f.typist.complete }))
      .filter((item) => !item.done && item.idx !== state.activeFieldIndex)

    // Bazen komşu çerçeveye geçerek tahtada doğal gezinme hissi ver.
    const jumpFrame = curRemaining.length === 0 || (curRemaining.length <= 3 && rand() < 0.42)

    if (jumpFrame) {
      const otherFrames = frames
        .map((f, fIdx) => ({
          fIdx,
          firstOpen: f.fields.findIndex((fld) => !fld.typist.complete)
        }))
        .filter((item) => item.firstOpen >= 0 && item.fIdx !== state.activeFrameIndex && Math.abs(item.fIdx - state.activeFrameIndex) <= 2)

      if (otherFrames.length > 0) {
        const pick = otherFrames[Math.floor(rand() * Math.min(2, otherFrames.length))]
        return { frameIndex: pick.fIdx, fieldIndex: pick.firstOpen }
      }
      if (curRemaining.length === 0) {
        const created = spawnFrame(0, false, state.activeFrameIndex + 1)
        return { frameIndex: created.index, fieldIndex: 0 }
      }
    }

    // Aynı çerçevede rastgele bir sonraki eksik alanı seç.
    const pick = curRemaining[Math.floor(rand() * Math.min(3, curRemaining.length))]
    return { frameIndex: state.activeFrameIndex, fieldIndex: pick.idx }
  }

  function applyCharToActive(kind: 'char' | 'space'): void {
    const field = state.getActiveField()
    if (!field.typist.complete) {
      const before = field.typist.caret
      field.typist.input(kind)
      if (field.typist.caret > before) state.totalTypedChars += 1
    }
    if (field.typist.complete) {
      editHistory.push({ frameIndex: state.activeFrameIndex, fieldIndex: state.activeFieldIndex })
      if (editHistory.length > 40) editHistory.shift()
      const next = pickNextTarget()
      focusField(next.frameIndex, next.fieldIndex, false)
    }
  }

  function flushQueuedChars(): void {
    let guard = 0
    while (state.queuedChars > 0 && state.focusProgress >= 1 && guard < 32) {
      state.queuedChars -= 1
      applyCharToActive('char')
      guard += 1
    }
  }

  function handleBackspace(): void {
    if (state.queuedChars > 0) {
      state.queuedChars -= 1
      return
    }
    const field = state.getActiveField()
    if (state.focusProgress < 1 || field.typist.caret === 0) {
      let prev = editHistory.pop()
      while (prev && Math.abs(prev.frameIndex - state.activeFrameIndex) > 2) prev = editHistory.pop()
      if (prev) {
        focusField(prev.frameIndex, prev.fieldIndex, true)
        const prevField = state.getActiveField()
        if (prevField.typist.caret > 0) {
          prevField.typist.input('backspace')
          state.totalTypedChars = Math.max(0, state.totalTypedChars - 1)
        }
        return
      }
    }
    if (field.typist.caret > 0) {
      field.typist.input('backspace')
      state.totalTypedChars = Math.max(0, state.totalTypedChars - 1)
    }
  }

  function handleEnter(): void {
    // Mevcut bileşeni sakinçe tamamla.
    state.queuedChars = 0
    const curField = state.getActiveField()
    while (!curField.typist.complete) {
      curField.typist.input('char')
      state.totalTypedChars += 1
    }
    editHistory.push({ frameIndex: state.activeFrameIndex, fieldIndex: state.activeFieldIndex })
    if (editHistory.length > 40) editHistory.shift()

    // Yanına yeni bir çerçeve/varyant yerleştir ve bloklarını kaydırarak getir.
    const created = spawnFrame(0, false, state.activeFrameIndex + 1)
    focusField(created.index, 0, false)
  }

  function input(kind: SceneInput): void {
    if (kind === 'char' || kind === 'space') {
      if (state.focusProgress < 1) {
        state.queuedChars += 1
        // Kuyrukta tuş varken alan geçişini hızlandır (< 0.4 sn).
        focusDurationMs = Math.min(focusDurationMs, 300)
      } else {
        applyCharToActive(kind)
      }
    } else if (kind === 'backspace') {
      handleBackspace()
    } else if (kind === 'enter') {
      handleEnter()
    }
  }

  function step(dtMs: number): void {
    if (dtMs <= 0) return

    if (state.focusProgress < 1) {
      state.focusProgress = clamp(state.focusProgress + dtMs / focusDurationMs)
      if (state.focusProgress >= 1) {
        state.clickPulse = 1
        flushQueuedChars()
      }
    }

    if (state.cameraT < 1) {
      state.cameraT = clamp(state.cameraT + dtMs / state.cameraDurationMs)
      state.cameraX = lerp(state.cameraFromX, state.cameraToX, easeOutCubic(state.cameraT))
    }

    for (const f of frames) {
      if (f.enterProgress < 1) {
        f.enterProgress = clamp(f.enterProgress + dtMs / 1300)
      }
    }

    if (state.clickPulse > 0) {
      state.clickPulse = Math.max(0, state.clickPulse - dtMs / 460)
    }
  }

  function isMoving(): boolean {
    if (state.queuedChars > 0) return true
    if (state.cameraT < 1 || state.clickPulse > 0) return true
    if (state.focusProgress < 1) return true
    for (const f of frames) {
      if (f.enterProgress < 1) return true
    }
    return false
  }

  return state
}
