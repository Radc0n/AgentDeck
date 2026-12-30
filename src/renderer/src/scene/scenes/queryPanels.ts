import { COLORS, clamp, drawPanel, label, mono, ui, withClip, type Rect } from '../theme'
import type { QueryModel } from './queryModel'

const SURFACE_ALT = '#111215'
const HEADER_BG = '#15171b'
const DIVIDER = 'rgba(255, 255, 255, 0.08)'
const ROW_STRIPE = 'rgba(255, 255, 255, 0.022)'

function truncate(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text
  return maxChars > 1 ? `${text.slice(0, maxChars - 1)}…` : ''
}

/** Sonuç tablosu; önceki sorgu sonucu yazım sırasında soluk kalır. */
export function drawResultTable(
  ctx: CanvasRenderingContext2D,
  box: Rect,
  model: QueryModel,
  alpha: number
): void {
  drawPanel(ctx, box, SURFACE_ALT, DIVIDER, 8)
  withClip(ctx, box, () => {
    const res = model.result
    const headerH = 36
    ctx.save()
    ctx.globalAlpha = alpha

    const titleText = model.resultStale ? 'PREVIOUS RESULT' : 'RESULT'
    label(ctx, titleText, box.x + 16, box.y + 23, model.resultStale ? COLORS.faint : COLORS.muted, mono(11))

    const meta = `${res.rows.length} rows · ${res.execMs} ms`
    label(
      ctx,
      meta,
      box.x + box.width - 16,
      box.y + 23,
      COLORS.faint,
      mono(11),
      'right'
    )

    const colBarY = box.y + headerH
    const colBarH = 28
    ctx.fillStyle = HEADER_BG
    ctx.fillRect(box.x + 1, colBarY, box.width - 2, colBarH)
    ctx.fillStyle = DIVIDER
    ctx.fillRect(box.x + 1, colBarY, box.width - 2, 1)
    ctx.fillRect(box.x + 1, colBarY + colBarH - 1, box.width - 2, 1)

    const padX = 16
    const innerW = Math.max(60, box.width - padX * 2)
    const totalWeight = res.columns.reduce((sum, col) => sum + col.weight, 0)
    const colRects: { x: number; w: number }[] = []
    let cx = box.x + padX
    for (const col of res.columns) {
      const w = (col.weight / totalWeight) * innerW
      colRects.push({ x: cx, w })
      const tx = col.align === 'right' ? cx + w - 4 : cx
      label(ctx, col.label, tx, colBarY + 18, COLORS.muted, mono(11), col.align)
      cx += w
    }

    const rowsTop = colBarY + colBarH + 4
    const availH = Math.max(20, box.y + box.height - rowsTop - 8)
    const rowH = Math.min(36, Math.max(24, Math.floor(availH / Math.max(1, res.rows.length))))

    res.rows.forEach((row, rIdx) => {
      const y = rowsTop + rIdx * rowH
      if (y + rowH > box.y + box.height - 4) return

      const staggerStart = (rIdx / Math.max(1, res.rows.length)) * 0.55
      const rowAlpha = clamp((model.rowReveal - staggerStart) / 0.45)
      if (rowAlpha <= 0.01) return

      ctx.save()
      ctx.globalAlpha = alpha * rowAlpha

      if (rIdx % 2 === 1) {
        ctx.fillStyle = ROW_STRIPE
        ctx.fillRect(box.x + 1, y, box.width - 2, rowH)
      }
      if (rIdx > 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.035)'
        ctx.fillRect(box.x + 1, y, box.width - 2, 1)
      }

      const isPeak = row.value === res.maxValue
      if (isPeak) {
        ctx.fillStyle = COLORS.running
        ctx.fillRect(box.x + 1, y + 4, 2.5, rowH - 8)
      }
      const baseline = y + Math.round(rowH * 0.64)

      res.columns.forEach((col, cIdx) => {
        const rect = colRects[cIdx]
        const text = row.cells[cIdx] ?? ''
        const maxChars = Math.max(4, Math.floor((rect.w - 8) / 7.2))
        const tx = col.align === 'right' ? rect.x + rect.w - 4 : rect.x
        const color =
          cIdx === 0
            ? isPeak
              ? COLORS.strong
              : COLORS.text
            : cIdx === 1 && isPeak
              ? COLORS.running
              : COLORS.muted
        label(ctx, truncate(text, maxChars), tx, baseline, color, mono(12), col.align)
      })

      ctx.restore()
    })

    ctx.restore()
  })
}

/** Dock yanındaki özet kartları ve son sorgu geçmişi. */
export function drawQueryBottomStrip(
  ctx: CanvasRenderingContext2D,
  strip: Rect,
  model: QueryModel,
  resultAlpha: number
): void {
  const twoCols = strip.width >= 600
  const gap = 12
  const leftW = twoCols ? Math.round((strip.width - gap) * 0.55) : strip.width
  const leftCard: Rect = { x: strip.x, y: strip.y, width: leftW, height: strip.height }

  drawPanel(ctx, leftCard, SURFACE_ALT, DIVIDER, 8)
  withClip(ctx, leftCard, () => {
    ctx.save()
    ctx.globalAlpha = resultAlpha

    const res = model.result
    label(
      ctx,
      model.resultStale ? 'SUMMARY · PREVIOUS' : 'SUMMARY',
      leftCard.x + 16,
      leftCard.y + 24,
      COLORS.faint,
      mono(11)
    )
    label(ctx, res.title, leftCard.x + leftCard.width - 16, leftCard.y + 24, COLORS.muted, ui(12), 'right')

    const tileTop = leftCard.y + 42
    const tileH = Math.max(76, leftCard.height - 56)
    const innerW = leftCard.width - 32
    const tileGap = 10
    const tileW = (innerW - tileGap * 2) / 3

    const kpis = [
      { label: 'PEAK GROUP', value: res.peakLabel, sub: res.peakDisplay, ratio: 1, color: COLORS.running },
      { label: 'MEAN VALUE', value: res.avgDisplay, sub: `${res.rows.length} groups`, ratio: res.avgRatio, color: '#5874a3' },
      {
        label: 'EXECUTION',
        value: `${res.execMs} ms`,
        sub: 'index scan',
        ratio: clamp(res.execMs / 45, 0.14, 1),
        color: COLORS.done
      }
    ]

    kpis.forEach((kpi, idx) => {
      const tx = leftCard.x + 16 + idx * (tileW + tileGap)
      drawPanel(ctx, { x: tx, y: tileTop, width: tileW, height: tileH }, '#15181e', DIVIDER, 6)
      const contentTop = tileTop + Math.max(18, Math.round((tileH - 86) / 2))
      label(ctx, kpi.label, tx + 14, contentTop + 10, COLORS.faint, mono(11))
      const maxValChars = Math.max(6, Math.floor((tileW - 28) / 9.8))
      label(
        ctx,
        truncate(kpi.value, maxValChars),
        tx + 14,
        contentTop + 40,
        idx === 0 ? COLORS.running : COLORS.strong,
        mono(16)
      )
      label(ctx, truncate(kpi.sub, maxValChars + 4), tx + 14, contentTop + 62, COLORS.muted, mono(11))

      // Alt ince oran çubuğu
      const barY = tileTop + tileH - 14
      const barW = Math.max(20, tileW - 28)
      ctx.fillStyle = '#20242c'
      ctx.beginPath()
      ctx.roundRect(tx + 14, barY, barW, 3, 1.5)
      ctx.fill()
      ctx.fillStyle = kpi.color
      ctx.beginPath()
      ctx.roundRect(tx + 14, barY, Math.max(4, barW * kpi.ratio), 3, 1.5)
      ctx.fill()
    })

    ctx.restore()
  })

  if (!twoCols) return

  const rightCard: Rect = {
    x: strip.x + leftW + gap,
    y: strip.y,
    width: strip.width - leftW - gap,
    height: strip.height
  }
  drawPanel(ctx, rightCard, SURFACE_ALT, DIVIDER, 8)
  withClip(ctx, rightCard, () => {
    label(ctx, 'QUERY HISTORY', rightCard.x + 16, rightCard.y + 24, COLORS.faint, mono(11))
    label(
      ctx,
      model.running ? 'running…' : 'idle',
      rightCard.x + rightCard.width - 16,
      rightCard.y + 24,
      model.running ? COLORS.running : COLORS.faint,
      mono(11),
      'right'
    )

    const items = model.recentQueries.slice(0, 4)
    const rowH = Math.min(36, (rightCard.height - 44) / Math.max(1, items.length))
    items.forEach((item, idx) => {
      const y = rightCard.y + 38 + idx * rowH
      const midY = y + rowH * 0.58
      ctx.fillStyle = COLORS.done
      ctx.beginPath()
      ctx.arc(rightCard.x + 18, midY - 4, 3, 0, Math.PI * 2)
      ctx.fill()

      const maxTitle = Math.max(10, Math.floor((rightCard.width - 165) / 7.2))
      label(
        ctx,
        truncate(item.title, maxTitle),
        rightCard.x + 30,
        midY,
        idx === 0 ? COLORS.text : COLORS.muted,
        ui(12, idx === 0 ? 500 : 400)
      )

      const rightInfo = `${item.rows}r · ${item.execMs} ms`
      label(ctx, rightInfo, rightCard.x + rightCard.width - 16, midY, COLORS.faint, mono(11), 'right')
    })
  })
}
