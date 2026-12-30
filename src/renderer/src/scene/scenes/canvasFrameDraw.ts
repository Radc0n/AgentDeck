import {
  COLORS, clamp, drawCaret, easeOutCubic, label, mono, ui, withClip, type Rect
} from '../theme'
import { drawArchetypeChrome, FRAME_PALETTE } from './canvasLayouts'
import { CANVAS_ROLES, type CanvasArtboard, type CanvasModel, type FieldInstance } from './canvasModel'

export { FRAME_PALETTE }

function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number, font: string): string {
  ctx.save()
  ctx.font = font
  if (ctx.measureText(text).width <= maxW) {
    ctx.restore()
    return text
  }
  let lo = 0
  let hi = text.length
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (ctx.measureText(text.slice(0, mid) + '…').width <= maxW) lo = mid
    else hi = mid - 1
  }
  ctx.restore()
  return text.slice(0, lo) + '…'
}

function measurePrefixWidth(ctx: CanvasRenderingContext2D, text: string, font: string): number {
  ctx.save()
  ctx.font = font
  const w = ctx.measureText(text).width
  ctx.restore()
  return w
}

function blockSlideOffset(enterProgress: number, order: number): { dy: number; alpha: number } {
  if (enterProgress >= 1) return { dy: 0, alpha: 1 }
  const delay = order * 0.08
  const local = clamp((enterProgress - delay) / (1 - delay))
  const eased = easeOutCubic(local)
  return { dy: (1 - eased) * 14, alpha: eased }
}

function drawSkeletonBar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = FRAME_PALETTE.skeleton
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, h * 0.45)
  ctx.fill()
}

function drawSelectionBox(
  ctx: CanvasRenderingContext2D, rect: Rect, color: string, pulse: number, showSize = true
): void {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = 1.5
  ctx.strokeRect(rect.x - 2, rect.y - 2, rect.width + 4, rect.height + 4)

  if (pulse > 0.05) {
    const expand = (1 - pulse) * 7
    ctx.strokeStyle = `rgba(122, 167, 255, ${(pulse * 0.45).toFixed(3)})`
    ctx.lineWidth = 1
    ctx.strokeRect(rect.x - 2 - expand, rect.y - 2 - expand, rect.width + 4 + expand * 2, rect.height + 4 + expand * 2)
  }

  const hs = 5
  const corners = [
    [rect.x - 2, rect.y - 2],
    [rect.x + rect.width + 2, rect.y - 2],
    [rect.x - 2, rect.y + rect.height + 2],
    [rect.x + rect.width + 2, rect.y + rect.height + 2]
  ]
  for (const [cx, cy] of corners) {
    ctx.fillStyle = '#f2f5f9'
    ctx.strokeStyle = color
    ctx.lineWidth = 1.3
    ctx.fillRect(cx - hs * 0.5, cy - hs * 0.5, hs, hs)
    ctx.strokeRect(cx - hs * 0.5, cy - hs * 0.5, hs, hs)
  }

  if (showSize) {
    const pillText = `${Math.round(rect.width)} × ${Math.round(rect.height)}`
    const pw = pillText.length * 6.8 + 12
    const px = rect.x + rect.width - pw + 2
    const py = rect.y - 19
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.roundRect(px, py, pw, 16, 4)
    ctx.fill()
    label(ctx, pillText, px + pw * 0.5, py + 12, '#0c0c0c', mono(11), 'center')
  }
  ctx.restore()
}

function drawFieldContent(
  ctx: CanvasRenderingContext2D,
  frame: CanvasArtboard,
  field: FieldInstance,
  ox: number,
  oy: number,
  isSelected: boolean,
  now: number,
  still: boolean
): void {
  const rx = ox + field.rect.x
  const ry = oy + field.rect.y
  const rw = field.rect.width
  const rh = field.rect.height
  const text = field.typist.text
  const hasText = text.length > 0
  const accent = frame.blueprint.accent
  const isCentered = Boolean(field.centered)

  if (field.kind === 'heading') {
    const font = ui(17, 600)
    if (hasText) {
      const shown = fitText(ctx, text, rw - 6, font)
      const tx = isCentered ? rx + rw * 0.5 : rx
      label(ctx, shown, tx, ry + 21, FRAME_PALETTE.ink, font, isCentered ? 'center' : 'left')
      if (isSelected) {
        const w = measurePrefixWidth(ctx, shown, font)
        const cx = isCentered ? tx + w * 0.5 + 2 : rx + w + 2
        drawCaret(ctx, cx, ry + 6, 18, now, still, accent)
      }
    } else {
      const sw = rw * 0.64
      drawSkeletonBar(ctx, isCentered ? rx + (rw - sw) * 0.5 : rx, ry + 8, sw, 13)
      if (isSelected) drawCaret(ctx, isCentered ? rx + rw * 0.5 : rx + 2, ry + 6, 17, now, still, accent)
    }
    return
  }

  if (field.kind === 'subtitle') {
    const font = ui(12, 400)
    if (hasText) {
      const shown = fitText(ctx, text, rw - 6, font)
      const tx = isCentered ? rx + rw * 0.5 : rx
      label(ctx, shown, tx, ry + 15, FRAME_PALETTE.mutedInk, font, isCentered ? 'center' : 'left')
      if (isSelected) {
        const w = measurePrefixWidth(ctx, shown, font)
        const cx = isCentered ? tx + w * 0.5 + 2 : rx + w + 2
        drawCaret(ctx, cx, ry + 3, 14, now, still, accent)
      }
    } else {
      const sw = rw * 0.78
      drawSkeletonBar(ctx, isCentered ? rx + (rw - sw) * 0.5 : rx, ry + 6, sw, 9)
      if (isSelected) drawCaret(ctx, isCentered ? rx + rw * 0.5 : rx + 2, ry + 3, 14, now, still, accent)
    }
    return
  }

  if (field.kind === 'metric') {
    const inPricing = frame.blueprint.archetype === 'pricing'
    if (!inPricing) {
      ctx.fillStyle = FRAME_PALETTE.card
      ctx.strokeStyle = FRAME_PALETTE.subtleBorder
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.roundRect(rx, ry, rw, rh, 7)
      ctx.fill()
      ctx.stroke()
    }
    const padX = inPricing ? 2 : 12
    label(ctx, field.meta ?? 'METRIC', rx + padX, ry + (inPricing ? 12 : 20), FRAME_PALETTE.faintInk, mono(11))
    const font = ui(inPricing ? 17 : 15, 600)
    const valY = ry + (inPricing ? 36 : 43)
    if (hasText) {
      const shown = fitText(ctx, text, rw - padX * 2, font)
      label(ctx, shown, rx + padX, valY, FRAME_PALETTE.ink, font)
      if (isSelected) {
        const w = measurePrefixWidth(ctx, shown, font)
        drawCaret(ctx, rx + padX + w + 2, valY - 14, 16, now, still, accent)
      }
    } else {
      drawSkeletonBar(ctx, rx + padX, valY - 11, rw * 0.62, 12)
      if (isSelected) drawCaret(ctx, rx + padX, valY - 13, 15, now, still, accent)
    }
    return
  }

  if (field.kind === 'input') {
    const isSearch = rh <= 36
    const boxY = isSearch ? ry : ry + 19
    const boxH = isSearch ? rh : rh - 19
    if (!isSearch) {
      label(ctx, field.meta ?? field.label, rx, ry + 13, FRAME_PALETTE.mutedInk, ui(11, 500))
    }
    ctx.fillStyle = FRAME_PALETTE.input
    ctx.strokeStyle = isSelected ? accent : FRAME_PALETTE.border
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.roundRect(rx, boxY, rw, boxH, isSearch ? 16 : 6)
    ctx.fill()
    ctx.stroke()

    let textLeft = rx + 11
    if (isSearch) {
      // Arama simgesi.
      ctx.strokeStyle = FRAME_PALETTE.faintInk
      ctx.lineWidth = 1.3
      ctx.beginPath()
      ctx.arc(rx + 16, boxY + boxH * 0.5 - 1, 4.5, 0, Math.PI * 2)
      ctx.moveTo(rx + 19.5, boxY + boxH * 0.5 + 2.5)
      ctx.lineTo(rx + 23, boxY + boxH * 0.5 + 6)
      ctx.stroke()
      textLeft = rx + 30
    }

    const font = isSearch ? mono(11) : ui(12, 500)
    const textY = boxY + boxH * 0.5 + 4
    if (hasText) {
      const shown = fitText(ctx, text, rw - (textLeft - rx) - 12, font)
      label(ctx, shown, textLeft, textY, FRAME_PALETTE.ink, font)
      if (isSelected) {
        const w = measurePrefixWidth(ctx, shown, font)
        drawCaret(ctx, textLeft + w + 2, textY - 12, 14, now, still, accent)
      }
    } else {
      drawSkeletonBar(ctx, textLeft, boxY + boxH * 0.5 - 4, rw * 0.52, 8)
      if (isSelected) drawCaret(ctx, textLeft, textY - 12, 14, now, still, accent)
    }
    return
  }

  if (field.kind === 'tableRow') {
    const metaW = field.meta ? field.meta.length * 6.8 + 16 : 0
    ctx.fillStyle = hasText ? accent : FRAME_PALETTE.skeleton
    ctx.beginPath()
    ctx.roundRect(rx + 12, ry + rh * 0.5 - 5, 10, 10, 3)
    ctx.fill()
    const font = frame.blueprint.slug === 'tokens' ? mono(11) : ui(12, 500)
    if (hasText) {
      const shown = fitText(ctx, text, rw - 38 - metaW, font)
      label(ctx, shown, rx + 29, ry + rh * 0.5 + 4, FRAME_PALETTE.ink, font)
      if (isSelected) {
        const w = measurePrefixWidth(ctx, shown, font)
        drawCaret(ctx, rx + 29 + w + 2, ry + rh * 0.5 - 8, 14, now, still, accent)
      }
    } else {
      drawSkeletonBar(ctx, rx + 29, ry + rh * 0.5 - 4, (rw - 86) * 0.72, 9)
      if (isSelected) drawCaret(ctx, rx + 29, ry + rh * 0.5 - 8, 14, now, still, accent)
    }
    if (field.meta) {
      label(ctx, field.meta, rx + rw - 12, ry + rh * 0.5 + 4, FRAME_PALETTE.faintInk, mono(11), 'right')
    }
    return
  }

  if (field.kind === 'tierItem') {
    const font = ui(11, 500)
    label(ctx, '✓', rx + 2, ry + 17, hasText ? accent : FRAME_PALETTE.skeleton, ui(11, 600))
    if (hasText) {
      const shown = fitText(ctx, text, rw - 20, font)
      label(ctx, shown, rx + 16, ry + 17, FRAME_PALETTE.ink, font)
      if (isSelected) {
        const w = measurePrefixWidth(ctx, shown, font)
        drawCaret(ctx, rx + 16 + w + 2, ry + 5, 13, now, still, accent)
      }
    } else {
      drawSkeletonBar(ctx, rx + 16, ry + 9, rw * 0.74, 8)
      if (isSelected) drawCaret(ctx, rx + 16, ry + 5, 13, now, still, accent)
    }
    return
  }

  if (field.kind === 'bubble') {
    const isRight = field.rect.x > 24
    ctx.fillStyle = isRight ? '#cfd9e6' : FRAME_PALETTE.card
    ctx.strokeStyle = isRight ? '#b3c2d6' : FRAME_PALETTE.subtleBorder
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.roundRect(rx, ry, rw, rh, 10)
    ctx.fill()
    ctx.stroke()

    label(ctx, field.meta ?? 'Studio', rx + 12, ry + 18, FRAME_PALETTE.faintInk, mono(11))
    const font = ui(12, 400)
    if (hasText) {
      const shown = fitText(ctx, text, rw - 24, font)
      label(ctx, shown, rx + 12, ry + 41, FRAME_PALETTE.ink, font)
      if (isSelected) {
        const w = measurePrefixWidth(ctx, shown, font)
        drawCaret(ctx, rx + 12 + w + 2, ry + 29, 14, now, still, accent)
      }
    } else {
      drawSkeletonBar(ctx, rx + 12, ry + 32, rw * 0.72, 9)
      if (isSelected) drawCaret(ctx, rx + 12, ry + 29, 14, now, still, accent)
    }
    return
  }

  if (field.kind === 'list') {
    ctx.fillStyle = FRAME_PALETTE.card
    ctx.strokeStyle = FRAME_PALETTE.subtleBorder
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.roundRect(rx, ry, rw, rh, 7)
    ctx.fill()
    ctx.stroke()

    if (frame.blueprint.archetype === 'chart') {
      ctx.fillStyle = accent
      ctx.fillRect(rx, ry + 6, 3, rh - 12)
    } else {
      ctx.fillStyle = hasText ? accent : FRAME_PALETTE.skeleton
      ctx.beginPath()
      ctx.arc(rx + 14, ry + rh * 0.5, 3.5, 0, Math.PI * 2)
      ctx.fill()
    }

    const metaW = field.meta ? field.meta.length * 6.8 + 14 : 0
    const font = ui(12, 500)
    if (hasText) {
      const shown = fitText(ctx, text, rw - 34 - metaW, font)
      label(ctx, shown, rx + 25, ry + rh * 0.5 + 4, FRAME_PALETTE.ink, font)
      if (isSelected) {
        const w = measurePrefixWidth(ctx, shown, font)
        drawCaret(ctx, rx + 25 + w + 2, ry + rh * 0.5 - 8, 14, now, still, accent)
      }
    } else {
      drawSkeletonBar(ctx, rx + 25, ry + rh * 0.5 - 4, (rw - 48) * 0.68, 9)
      if (isSelected) drawCaret(ctx, rx + 25, ry + rh * 0.5 - 8, 14, now, still, accent)
    }
    if (field.meta) {
      label(ctx, field.meta, rx + rw - 12, ry + rh * 0.5 + 4, FRAME_PALETTE.faintInk, mono(11), 'right')
    }
    return
  }

  if (field.kind === 'button') {
    // İkincil buton yalnızca standart alt çubuk yerleşimlerinde görünür.
    const showSecondary =
      !isCentered &&
      frame.blueprint.archetype !== 'pricing' &&
      frame.blueprint.archetype !== 'thread'
    if (showSecondary) {
      const secW = 120
      const secX = ox + 20
      ctx.fillStyle = FRAME_PALETTE.header
      ctx.strokeStyle = FRAME_PALETTE.border
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.roundRect(secX, ry, secW, rh, 6)
      ctx.fill()
      ctx.stroke()
      const secText = frame.blueprint.archetype === 'table' ? 'Copy JSON' : frame.blueprint.archetype === 'form' ? 'Reset' : 'Preview'
      label(ctx, secText, secX + secW * 0.5, ry + rh * 0.5 + 4, FRAME_PALETTE.mutedInk, ui(12, 500), 'center')
    }

    ctx.fillStyle = hasText ? accent : '#c5ccd6'
    ctx.beginPath()
    ctx.roundRect(rx, ry, rw, rh, 6)
    ctx.fill()
    const font = ui(12, 600)
    if (hasText) {
      const shown = fitText(ctx, text, rw - 18, font)
      label(ctx, shown, rx + rw * 0.5, ry + rh * 0.5 + 4, '#eef3fb', font, 'center')
      if (isSelected) {
        const w = measurePrefixWidth(ctx, shown, font)
        drawCaret(ctx, rx + rw * 0.5 + w * 0.5 + 2, ry + 9, 15, now, still, '#eef3fb')
      }
    } else {
      drawSkeletonBar(ctx, rx + rw * 0.25, ry + rh * 0.5 - 4, rw * 0.5, 8)
      if (isSelected) drawCaret(ctx, rx + rw * 0.25, ry + 9, 15, now, still, FRAME_PALETTE.ink)
    }
    return
  }

  // Token / özellik çubuğu.
  ctx.fillStyle = '#cfd4dc'
  ctx.strokeStyle = isSelected ? accent : '#bec5cf'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.roundRect(rx, ry, rw, rh, 5)
  ctx.fill()
  ctx.stroke()

  label(ctx, frame.blueprint.tokenName, rx + 10, ry + 18, FRAME_PALETTE.mutedInk, mono(11))
  if (hasText) {
    const shown = fitText(ctx, text, rw * 0.54, mono(11))
    label(ctx, shown, rx + rw - 10, ry + 18, accent, mono(11), 'right')
  } else {
    drawSkeletonBar(ctx, rx + rw - Math.min(82, rw * 0.36), ry + 10, Math.min(72, rw * 0.32), 8)
  }
}

export function drawArtboard(
  ctx: CanvasRenderingContext2D,
  frame: CanvasArtboard,
  model: CanvasModel,
  screenX: number,
  screenY: number,
  now: number,
  still: boolean
): void {
  const isFrameActive = frame.index === model.activeFrameIndex
  const enter = frame.enterProgress
  const frameAlpha = easeOutCubic(clamp(enter * 1.6))
  const frameDy = (1 - easeOutCubic(enter)) * 18
  const ox = Math.round(screenX)
  const oy = Math.round(screenY + frameDy)

  let doneCount = 0
  for (let i = 0; i < frame.fields.length; i++) {
    if (frame.fields[i].typist.complete) doneCount += 1
  }
  const pct = doneCount / frame.fields.length

  ctx.save()
  ctx.globalAlpha = frameAlpha

  label(ctx, `${frame.code}  /  ${frame.blueprint.title}`, ox, oy - 11, isFrameActive ? COLORS.running : COLORS.muted, mono(11))
  label(ctx, `${doneCount}/${frame.fields.length} ready`, ox + frame.width, oy - 11, doneCount === frame.fields.length ? COLORS.done : COLORS.faint, mono(11), 'right')

  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)'
  ctx.beginPath()
  ctx.roundRect(ox + 2, oy + 8, frame.width, frame.height, 10)
  ctx.fill()

  ctx.fillStyle = FRAME_PALETTE.surface
  ctx.strokeStyle = isFrameActive ? '#6389d6' : '#3a404a'
  ctx.lineWidth = isFrameActive ? 1.5 : 1
  ctx.beginPath()
  ctx.roundRect(ox, oy, frame.width, frame.height, 10)
  ctx.fill()
  ctx.stroke()

  withClip(ctx, { x: ox, y: oy, width: frame.width, height: frame.height }, () => {
    ctx.fillStyle = FRAME_PALETTE.header
    ctx.fillRect(ox, oy, frame.width, 40)
    ctx.fillStyle = FRAME_PALETTE.border
    ctx.fillRect(ox, oy + 40, frame.width, 1)

    ctx.fillStyle = frame.blueprint.accent
    ctx.beginPath()
    ctx.roundRect(ox + 18, oy + 12, 16, 16, 4)
    ctx.fill()
    ctx.fillStyle = '#e8edf5'
    ctx.fillRect(ox + 22, oy + 16, 4, 8)
    ctx.fillRect(ox + 27, oy + 16, 3, 4)

    label(ctx, 'Kestrel', ox + 42, oy + 24, FRAME_PALETTE.ink, ui(12, 600))
    label(ctx, `/ ${frame.blueprint.slug}`, ox + 90, oy + 24, FRAME_PALETTE.faintInk, mono(11))

    const badgeW = frame.variant.length * 6.8 + 16
    ctx.fillStyle = '#c4cad4'
    ctx.beginPath()
    ctx.roundRect(ox + frame.width - 18 - badgeW, oy + 11, badgeW, 18, 9)
    ctx.fill()
    label(ctx, frame.variant, ox + frame.width - 18 - badgeW * 0.5, oy + 23, FRAME_PALETTE.ink, mono(11), 'center')

    ctx.fillStyle = '#c4cad4'
    ctx.fillRect(ox + 20, oy + 51, frame.width - 40, 3)
    ctx.fillStyle = frame.blueprint.accent
    ctx.fillRect(ox + 20, oy + 51, (frame.width - 40) * pct, 3)

    // Yerleşime özgü yapısal krom (grafik, illüstrasyon, tablo başlığı, fiyat kartları).
    drawArchetypeChrome(ctx, frame, ox, oy, pct)

    for (let i = 0; i < frame.fields.length; i++) {
      const field = frame.fields[i]
      const slide = blockSlideOffset(enter, i)
      const isSelected =
        isFrameActive &&
        i === model.activeFieldIndex &&
        model.focusProgress >= 1
      ctx.save()
      ctx.globalAlpha = frameAlpha * slide.alpha
      drawFieldContent(ctx, frame, field, ox, oy + slide.dy, isSelected, now, still)
      ctx.restore()
    }
  })

  if (isFrameActive) {
    const activeField = frame.fields[model.activeFieldIndex]
    if (activeField.kind !== 'prop') {
      // Seçim yerinde belirir; alanlar arasında gezen bir öğe çizilmez.
      ctx.globalAlpha *= easeOutCubic(model.focusProgress)
      drawSelectionBox(
        ctx,
        {
          x: ox + activeField.rect.x,
          y: oy + activeField.rect.y,
          width: activeField.rect.width,
          height: activeField.rect.height
        },
        CANVAS_ROLES[model.activeRole].color,
        model.clickPulse,
        true
      )
    }
  }
  ctx.restore()
}
