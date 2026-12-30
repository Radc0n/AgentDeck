import { COLORS, drawCaret, drawPanel, label, mono, ui, withClip, type Rect } from '../theme'
import type { SceneFrame } from '../types'
import { FRAME_PALETTE } from './canvasFrameDraw'
import { CANVAS_ROLES, type CanvasArtboard, type CanvasModel, type CanvasRole } from './canvasModel'

export interface CanvasLayout {
  readonly dockOnLeft: boolean
  readonly toolbarH: number
  readonly layers: Rect | null
  readonly props: Rect
  readonly propInputRect: Rect
  readonly board: Rect
  readonly frameScale: number
  readonly frameBaseY: number
  readonly boardCenterX: number
  readonly shelfY: number | null
}

function countCompleted(frame: CanvasArtboard): number {
  let done = 0
  for (let i = 0; i < frame.fields.length; i++) {
    if (frame.fields[i].typist.complete) done += 1
  }
  return done
}

export function drawToolbar(ctx: CanvasRenderingContext2D, frame: SceneFrame, model: CanvasModel): void {
  ctx.fillStyle = '#111317'
  ctx.fillRect(0, 0, frame.width, 42)
  ctx.fillStyle = '#20242c'
  ctx.fillRect(0, 41, frame.width, 1)

  ctx.fillStyle = COLORS.running
  ctx.beginPath()
  ctx.roundRect(14, 13, 16, 16, 4)
  ctx.fill()
  label(ctx, 'Kestrel  /  App Screens', 38, 25, COLORS.strong, ui(13, 600))
  label(ctx, `${model.frames.length} frames`, 204, 25, COLORS.faint, mono(11))

  if (frame.width >= 960) {
    const tools = ['Select', 'Frame', 'Text', 'Spec']
    const startX = frame.width * 0.5 - 126
    for (let i = 0; i < tools.length; i++) {
      const tx = startX + i * 64
      const active = i === 0 || (i === 2 && model.activeRole === 'copy')
      if (i === 0) {
        ctx.fillStyle = '#1d2533'
        ctx.beginPath()
        ctx.roundRect(tx - 6, 9, 56, 24, 5)
        ctx.fill()
      }
      label(ctx, tools[i], tx + 22, 25, active ? COLORS.running : COLORS.muted, ui(11, 500), 'center')
    }
  }

  const roles = [CANVAS_ROLES.design, CANVAS_ROLES.copy, CANVAS_ROLES.ux]
  let rx = frame.width - 16
  for (let i = roles.length - 1; i >= 0; i--) {
    const c = roles[i]
    rx -= 66
    const isAct = c.role === model.activeRole
    ctx.fillStyle = isAct ? '#1d2330' : '#16191f'
    ctx.strokeStyle = isAct ? c.color : '#282d36'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.roundRect(rx, 9, 66, 24, 12)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = c.color
    ctx.beginPath()
    ctx.arc(rx + 12, 21, 3, 0, Math.PI * 2)
    ctx.fill()
    label(ctx, c.label, rx + 21, 25, isAct ? COLORS.strong : COLORS.muted, mono(11))
    rx -= 8
  }
}

export function drawLayersPanel(ctx: CanvasRenderingContext2D, model: CanvasModel, rect: Rect): void {
  drawPanel(ctx, rect, '#111317', '#222730', 8)
  withClip(ctx, rect, () => {
    const x = rect.x + 14
    const right = rect.x + rect.width - 14
    const innerW = rect.width - 28
    let y = rect.y + 24

    label(ctx, 'PAGES', x, y, COLORS.faint, mono(11))
    label(ctx, '3', right, y, COLORS.faint, mono(11), 'right')
    y += 20
    const pages: readonly [string, boolean][] = [
      ['App Screens', true],
      ['Component Kit', false],
      ['Stone Tokens', false]
    ]
    for (const [name, active] of pages) {
      if (active) {
        ctx.fillStyle = '#18202d'
        ctx.beginPath()
        ctx.roundRect(rect.x + 8, y - 13, rect.width - 16, 21, 5)
        ctx.fill()
      }
      label(ctx, active ? '●' : '○', x, y, active ? COLORS.running : '#4b525e', mono(11))
      label(ctx, name, x + 15, y, active ? COLORS.strong : COLORS.muted, ui(11, active ? 600 : 400))
      y += 22
    }

    y += 6
    ctx.fillStyle = '#1d222a'
    ctx.fillRect(x, y, innerW, 1)
    y += 20

    label(ctx, 'LAYERS', x, y, COLORS.faint, mono(11))
    label(ctx, `${model.frames.length}`, right, y, COLORS.muted, mono(11), 'right')
    y += 20

    const startIdx = Math.max(0, model.activeFrameIndex - 1)
    const shownFrames = model.frames.slice(startIdx, startIdx + 6)
    const bottomLimit = rect.y + rect.height - 44

    for (const f of shownFrames) {
      if (y > bottomLimit) break
      const isActFrame = f.index === model.activeFrameIndex
      const done = countCompleted(f)
      if (isActFrame) {
        ctx.fillStyle = '#18202d'
        ctx.beginPath()
        ctx.roundRect(rect.x + 8, y - 13, rect.width - 16, 22, 5)
        ctx.fill()
      }
      label(ctx, isActFrame ? '▾' : '▸', x, y, isActFrame ? COLORS.running : COLORS.faint, mono(11))
      label(ctx, `${f.code} ${f.blueprint.title}`, x + 14, y, isActFrame ? COLORS.strong : COLORS.text, ui(11, isActFrame ? 600 : 400))
      label(ctx, `${done}/${f.fields.length}`, right, y, done === f.fields.length ? COLORS.done : COLORS.faint, mono(11), 'right')
      y += 23

      if (isActFrame) {
        for (let fi = 0; fi < f.fields.length; fi++) {
          if (y > bottomLimit) break
          const fld = f.fields[fi]
          const isSel = fi === model.activeFieldIndex
          if (isSel) {
            ctx.fillStyle = '#202b3d'
            ctx.beginPath()
            ctx.roundRect(rect.x + 16, y - 13, rect.width - 24, 21, 4)
            ctx.fill()
          }
          const icon = fld.kind === 'button' ? '▢' : fld.kind === 'prop' ? '◆' : 'T'
          label(ctx, icon, x + 12, y, isSel ? COLORS.running : COLORS.faint, mono(11))
          label(ctx, fld.label, x + 26, y, isSel ? COLORS.strong : fld.typist.complete ? COLORS.muted : '#646b75', ui(11, isSel ? 500 : 400))
          if (fld.typist.complete) {
            ctx.fillStyle = COLORS.done
            ctx.beginPath()
            ctx.arc(right - 3, y - 4, 2.3, 0, Math.PI * 2)
            ctx.fill()
          }
          y += 21
        }
        y += 5
      }
    }

    const footY = rect.y + rect.height - 14
    ctx.fillStyle = '#1d222a'
    ctx.fillRect(x, footY - 18, innerW, 1)
    label(ctx, '8pt grid', x, footY, COLORS.faint, mono(11))
    label(ctx, '100%', right, footY, COLORS.muted, mono(11), 'right')
  })
}

export function drawPropertyPanel(
  ctx: CanvasRenderingContext2D,
  model: CanvasModel,
  layout: CanvasLayout,
  now: number,
  still: boolean
): void {
  const rect = layout.props
  const activeFrame = model.getActiveFrame()
  const activeField = model.getActiveField()
  const isPropFocused = activeField.kind === 'prop' && model.focusProgress >= 1

  drawPanel(ctx, rect, '#111317', '#222730', 8)
  withClip(ctx, rect, () => {
    const x = rect.x + 14
    const right = rect.x + rect.width - 14
    const innerW = rect.width - 28
    let y = rect.y + 24

    label(ctx, 'INSPECT', x, y, COLORS.faint, mono(11))
    label(ctx, activeField.role.toUpperCase(), right, y, CANVAS_ROLES[activeField.role].color, mono(11), 'right')
    y += 22
    label(ctx, activeField.label, x, y, COLORS.strong, ui(14, 600))
    y += 17
    label(ctx, `${activeFrame.blueprint.title}  ·  ${activeField.kind}`, x, y, COLORS.muted, mono(11))

    y += 16
    ctx.fillStyle = '#1d222a'
    ctx.fillRect(x, y, innerW, 1)
    y += 20
    label(ctx, 'LAYOUT', x, y, COLORS.faint, mono(11))
    y += 12

    const cells: readonly [string, string][] = [
      ['X', String(Math.round(activeField.rect.x))],
      ['Y', String(Math.round(activeField.rect.y))],
      ['W', String(Math.round(activeField.rect.width))],
      ['H', String(Math.round(activeField.rect.height))]
    ]
    const cw = (innerW - 8) / 2
    for (let i = 0; i < cells.length; i++) {
      const bx = x + (i % 2) * (cw + 8)
      const by = y + Math.floor(i / 2) * 30
      ctx.fillStyle = '#171a20'
      ctx.strokeStyle = '#252b34'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.roundRect(bx, by, cw, 24, 5)
      ctx.fill()
      ctx.stroke()
      label(ctx, cells[i][0], bx + 8, by + 16, COLORS.faint, mono(11))
      label(ctx, cells[i][1], bx + cw - 8, by + 16, COLORS.text, mono(11), 'right')
    }

    y += 74
    ctx.fillStyle = '#1d222a'
    ctx.fillRect(x, y, innerW, 1)
    y += 20
    label(ctx, 'STYLE', x, y, COLORS.faint, mono(11))
    y += 20
    ctx.fillStyle = activeField.kind === 'button' || activeField.kind === 'prop'
      ? activeFrame.blueprint.accent
      : FRAME_PALETTE.surface
    ctx.strokeStyle = '#3a414d'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.roundRect(x, y - 11, 14, 14, 3)
    ctx.fill()
    ctx.stroke()
    label(
      ctx,
      activeField.kind === 'button' ? activeFrame.blueprint.accentLabel : 'Stone Surface',
      x + 22,
      y,
      COLORS.text,
      ui(12, 500)
    )
    label(ctx, 'Inter', right, y, COLORS.muted, mono(11), 'right')

    const box = layout.propInputRect
    label(
      ctx,
      activeField.kind === 'prop' ? 'PROPERTY VALUE' : 'TEXT CONTENT',
      box.x,
      box.y - 8,
      isPropFocused ? COLORS.running : COLORS.faint,
      mono(11)
    )
    ctx.fillStyle = isPropFocused ? '#192231' : '#16191f'
    ctx.strokeStyle = isPropFocused ? COLORS.running : '#272d36'
    ctx.lineWidth = isPropFocused ? 1.4 : 1
    ctx.beginPath()
    ctx.roundRect(box.x, box.y, box.width, box.height, 6)
    ctx.fill()
    ctx.stroke()

    const val = activeField.typist.text
    const shown = val.length > 22 ? '…' + val.slice(val.length - 21) : val
    label(ctx, shown || 'Unset', box.x + 10, box.y + 20, shown ? COLORS.strong : '#555d69', mono(11))
    if (isPropFocused) {
      ctx.save()
      ctx.font = mono(11)
      const w = ctx.measureText(shown).width
      ctx.restore()
      drawCaret(ctx, box.x + 10 + w + 2, box.y + 8, 15, now, still, COLORS.running)
    }

    let py = box.y + box.height + 24
    if (py + 64 < rect.y + rect.height - 34) {
      ctx.fillStyle = '#1d222a'
      ctx.fillRect(x, py - 10, innerW, 1)
      const done = countCompleted(activeFrame)
      label(ctx, 'FRAME PROGRESS', x, py + 8, COLORS.faint, mono(11))
      label(ctx, `${done} / ${activeFrame.fields.length}`, right, py + 8, COLORS.text, mono(11), 'right')
      ctx.fillStyle = '#1b2028'
      ctx.fillRect(x, py + 18, innerW, 4)
      ctx.fillStyle = COLORS.running
      ctx.fillRect(x, py + 18, innerW * (done / activeFrame.fields.length), 4)
      py += 44
    }

    if (py + 120 < rect.y + rect.height - 34) {
      ctx.fillStyle = '#1d222a'
      ctx.fillRect(x, py - 10, innerW, 1)
      label(ctx, 'BOARD TOKENS', x, py + 8, COLORS.faint, mono(11))
      const tokens: readonly [string, string, string][] = [
        ['Surface', FRAME_PALETTE.surface, '#D8DCE2'],
        ['Card', FRAME_PALETTE.card, '#E4E7EC'],
        ['Accent', activeFrame.blueprint.accent, activeFrame.blueprint.accent.toUpperCase()],
        ['Ink', FRAME_PALETTE.ink, '#1A1E24']
      ]
      py += 28
      for (const [name, col, hex] of tokens) {
        ctx.fillStyle = col
        ctx.strokeStyle = '#3a414d'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.roundRect(x, py - 10, 12, 12, 3)
        ctx.fill()
        ctx.stroke()
        label(ctx, name, x + 20, py, COLORS.text, ui(11, 500))
        label(ctx, hex, right, py, COLORS.faint, mono(11), 'right')
        py += 23
      }
    }

    if (py + 108 < rect.y + rect.height - 34) {
      py += 8
      ctx.fillStyle = '#1d222a'
      ctx.fillRect(x, py - 8, innerW, 1)
      label(ctx, 'COLLABORATORS', x, py + 10, COLORS.faint, mono(11))
      py += 30
      const statuses: readonly [CanvasRole, string][] = [
        [CANVAS_ROLES.design, model.activeRole === 'design' ? `editing ${activeFrame.code}` : 'inspecting'],
        [CANVAS_ROLES.copy, model.activeRole === 'copy' ? `writing ${activeFrame.code}` : 'standing by'],
        [CANVAS_ROLES.ux, 'reviewing flow']
      ]
      for (const [cur, status] of statuses) {
        if (py > rect.y + rect.height - 42) break
        ctx.fillStyle = cur.color
        ctx.beginPath()
        ctx.arc(x + 4, py - 4, 3, 0, Math.PI * 2)
        ctx.fill()
        label(ctx, cur.label, x + 15, py, cur.role === model.activeRole ? COLORS.strong : COLORS.text, mono(11))
        label(ctx, status, right, py, COLORS.faint, mono(11), 'right')
        py += 24
      }
    }

    const footY = rect.y + rect.height - 14
    ctx.fillStyle = '#1d222a'
    ctx.fillRect(x, footY - 18, innerW, 1)
    label(ctx, 'Kestrel UI · v1.8', x, footY, COLORS.muted, mono(11))
    label(ctx, 'Auto layout', right, footY, '#57606c', mono(11), 'right')
  })
}

export function drawComponentShelf(
  ctx: CanvasRenderingContext2D, frame: SceneFrame, model: CanvasModel, layout: CanvasLayout
): void {
  if (layout.shelfY === null) return
  const y = layout.shelfY
  const h = frame.height - y - 14
  if (h < 120) return

  const x = layout.dockOnLeft ? frame.dock.x + frame.dock.width + 16 : layout.board.x + 8
  const right = layout.dockOnLeft ? layout.props.x - 16 : frame.dock.x - 16
  const w = right - x
  if (w < 340) return

  drawPanel(ctx, { x, y, width: w, height: h }, '#111317', '#222730', 8)
  withClip(ctx, { x, y, width: w, height: h }, () => {
    label(ctx, 'ARTBOARD STRIP', x + 16, y + 24, COLORS.faint, mono(11))
    label(ctx, `${model.frames.length} screens on board`, x + w - 16, y + 24, COLORS.muted, mono(11), 'right')

    const cardW = 136
    const cardH = Math.min(118, h - 46)
    const gap = 12
    const maxCards = Math.max(1, Math.floor((w - 32 + gap) / (cardW + gap)))
    const startIdx = Math.max(0, Math.min(model.frames.length - maxCards, model.activeFrameIndex - Math.floor(maxCards / 2)))
    for (let i = 0; i < Math.min(maxCards, model.frames.length - startIdx); i++) {
      const art = model.frames[startIdx + i]
      const cx = x + 16 + i * (cardW + gap)
      const cy = y + 38
      const isAct = art.index === model.activeFrameIndex
      const pct = countCompleted(art) / art.fields.length

      ctx.fillStyle = isAct ? '#1b2332' : '#16191f'
      ctx.strokeStyle = isAct ? COLORS.running : '#262b34'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.roundRect(cx, cy, cardW, cardH, 6)
      ctx.fill()
      ctx.stroke()

      // Mini açık maket önizlemesi (ekran yerleşimine göre farklı siluet).
      ctx.fillStyle = FRAME_PALETTE.surface
      ctx.beginPath()
      ctx.roundRect(cx + 10, cy + 10, cardW - 20, 52, 4)
      ctx.fill()
      if (art.blueprint.archetype === 'chart') {
        for (let b = 0; b < 6; b++) {
          ctx.fillStyle = b === 5 ? art.blueprint.accent : '#9aa6ba'
          const bh = 8 + ((b * 7) % 18)
          ctx.fillRect(cx + 18 + b * 15, cy + 44 - bh, 9, bh)
        }
      } else if (art.blueprint.archetype === 'pricing') {
        ctx.fillStyle = '#cfd5df'
        ctx.fillRect(cx + 16, cy + 18, 44, 34)
        ctx.fillStyle = art.blueprint.accent
        ctx.fillRect(cx + 66, cy + 18, 44, 34)
      } else if (art.blueprint.archetype === 'empty') {
        ctx.fillStyle = '#cfd5df'
        ctx.fillRect(cx + 34, cy + 16, 68, 22)
        ctx.fillStyle = art.blueprint.accent
        ctx.fillRect(cx + 46, cy + 44, 44, 8)
      } else {
        ctx.fillStyle = art.blueprint.accent
        ctx.fillRect(cx + 16, cy + 18, 22, 4)
        ctx.fillStyle = '#aeb6c2'
        ctx.fillRect(cx + 16, cy + 28, cardW - 44, 5)
        ctx.fillStyle = '#c1c7d0'
        ctx.fillRect(cx + 16, cy + 38, (cardW - 44) * Math.max(0.3, pct), 4)
        ctx.fillStyle = art.blueprint.accent
        ctx.fillRect(cx + cardW - 44, cy + 48, 26, 8)
      }

      label(ctx, `${art.code} ${art.blueprint.title}`, cx + 10, cy + 82, isAct ? COLORS.strong : COLORS.text, ui(11, 500))
      label(ctx, `${Math.round(pct * 100)}% complete`, cx + 10, cy + 100, isAct ? COLORS.running : COLORS.faint, mono(11))
    }
  })
}
