import { COLORS, clamp, label, mono, ui, withClip, type Rect } from '../theme'
import type { QueryResultView } from './queryModel'

const GRID_LINE = 'rgba(255, 255, 255, 0.06)'
const TRACK_BG = '#181b21'
const BAR_SECONDARY = '#3f5375'
const LINE_AREA = 'rgba(122, 167, 255, 0.11)'

function niceMax(raw: number): number {
  if (raw <= 0) return 10
  const exp = 10 ** Math.floor(Math.log10(raw))
  const norm = raw / exp
  if (norm <= 1.2) return 1.2 * exp
  if (norm <= 1.5) return 1.5 * exp
  if (norm <= 2) return 2 * exp
  if (norm <= 2.5) return 2.5 * exp
  if (norm <= 3) return 3 * exp
  if (norm <= 4) return 4 * exp
  if (norm <= 5) return 5 * exp
  if (norm <= 6) return 6 * exp
  if (norm <= 8) return 8 * exp
  return 10 * exp
}

function formatAxisTick(value: number, unit: string): string {
  const base =
    value >= 1000
      ? `${(value / 1000).toFixed(value % 1000 === 0 ? 0 : 1)}k`
      : value < 10 && !Number.isInteger(value)
        ? value.toFixed(1)
        : String(Math.round(value))
  if (unit === '%' || unit === 'k') return `${base}${unit}`
  return base
}

function shortLabel(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text
  return maxChars > 1 ? `${text.slice(0, maxChars - 1)}…` : ''
}

export function drawQueryChart(
  ctx: CanvasRenderingContext2D,
  box: Rect,
  result: QueryResultView,
  grow: number,
  alpha: number
): void {
  withClip(ctx, box, () => {
    ctx.save()
    ctx.globalAlpha = alpha

    const padX = 16
    const headerH = 38
    label(ctx, result.chartTitle, box.x + padX, box.y + 24, COLORS.text, ui(13, 600))

    const kindLabel =
      result.chartType === 'bar'
        ? `bars · ${result.chartUnit}`
        : result.chartType === 'line'
          ? `trend · ${result.chartUnit}`
          : `ranked · ${result.chartUnit}`
    label(ctx, kindLabel, box.x + box.width - padX, box.y + 24, COLORS.faint, mono(11), 'right')

    const plot: Rect = {
      x: box.x + padX,
      y: box.y + headerH,
      width: Math.max(40, box.width - padX * 2),
      height: Math.max(40, box.height - headerH - 12)
    }

    if (result.rows.length > 0) {
      if (result.chartType === 'hbar') {
        drawHorizontalBars(ctx, plot, result, grow)
      } else if (result.chartType === 'line') {
        drawLineChart(ctx, plot, result, grow)
      } else {
        drawVerticalBars(ctx, plot, result, grow)
      }
    }

    ctx.restore()
  })
}

function drawHorizontalBars(
  ctx: CanvasRenderingContext2D,
  plot: Rect,
  result: QueryResultView,
  grow: number
): void {
  const rows = result.rows
  const rowCount = rows.length
  const axisH = 22
  const rowsAreaH = Math.max(30, plot.height - axisH)
  const rowH = Math.min(48, rowsAreaH / Math.max(1, rowCount))
  const labelW = Math.min(116, Math.max(76, plot.width * 0.26))
  const valueW = 70
  const barX = plot.x + labelW + 10
  const barMaxW = Math.max(30, plot.width - labelW - valueW - 18)
  const scaleMax = niceMax(result.maxValue)
  const barH = Math.min(16, Math.max(9, rowH * 0.36))
  const usedH = rowH * rowCount

  // Dikey ölçek kılavuzları
  for (const frac of [0, 0.5, 1]) {
    const gx = Math.round(barX + barMaxW * frac)
    ctx.fillStyle = GRID_LINE
    ctx.fillRect(gx, plot.y + 2, 1, usedH)
    const align: CanvasTextAlign = frac === 0 ? 'left' : frac === 1 ? 'right' : 'center'
    label(
      ctx,
      formatAxisTick(scaleMax * frac, result.chartUnit),
      gx,
      plot.y + usedH + 15,
      COLORS.faint,
      mono(11),
      align
    )
  }

  rows.forEach((row, idx) => {
    const y = plot.y + idx * rowH + (rowH - barH) / 2
    const midY = y + barH / 2 + 4
    const isPeak = row.value === result.maxValue
    const ratio = clamp((row.value / scaleMax) * grow)

    const maxChars = Math.max(6, Math.floor(labelW / 7.2))
    label(ctx, shortLabel(row.label, maxChars), plot.x, midY, isPeak ? COLORS.strong : COLORS.muted, mono(11))

    ctx.fillStyle = TRACK_BG
    ctx.beginPath()
    ctx.roundRect(barX, y, barMaxW, barH, 3)
    ctx.fill()

    if (ratio > 0) {
      ctx.fillStyle = isPeak ? COLORS.running : BAR_SECONDARY
      ctx.beginPath()
      ctx.roundRect(barX, y, Math.max(3, barMaxW * ratio), barH, 3)
      ctx.fill()
    }

    const valStr = row.cells[1] ?? String(row.value)
    label(
      ctx,
      valStr,
      plot.x + plot.width,
      midY,
      isPeak ? COLORS.strong : COLORS.muted,
      mono(11),
      'right'
    )
  })
}

function drawVerticalBars(
  ctx: CanvasRenderingContext2D,
  plot: Rect,
  result: QueryResultView,
  grow: number
): void {
  const axisW = 46
  const topPad = 18
  const bottomH = 26
  const chartX = plot.x + axisW
  const chartW = Math.max(40, plot.width - axisW - 6)
  const chartY = plot.y + topPad
  const chartH = Math.max(30, plot.height - topPad - bottomH)
  const scaleMax = niceMax(result.maxValue)

  // Yatay ızgara çizgileri
  const ticks = 3
  for (let i = 0; i <= ticks; i += 1) {
    const t = i / ticks
    const gy = chartY + chartH * (1 - t)
    ctx.fillStyle = GRID_LINE
    ctx.fillRect(chartX, Math.round(gy), chartW, 1)
    label(ctx, formatAxisTick(scaleMax * t, result.chartUnit), chartX - 8, gy + 4, COLORS.faint, mono(11), 'right')
  }

  const rows = result.rows
  const slotW = chartW / rows.length
  const barW = Math.min(48, Math.max(16, slotW * 0.56))
  const maxLabelChars = Math.max(4, Math.floor(slotW / 7.2))

  rows.forEach((row, idx) => {
    const cx = chartX + slotW * (idx + 0.5)
    const isPeak = row.value === result.maxValue
    const h = Math.max(2, (row.value / scaleMax) * chartH * grow)
    const bx = Math.round(cx - barW / 2)
    const by = chartY + chartH - h

    ctx.fillStyle = isPeak ? COLORS.running : BAR_SECONDARY
    ctx.beginPath()
    ctx.roundRect(bx, by, barW, h, [3, 3, 0, 0])
    ctx.fill()

    if (grow > 0.35 && slotW >= 46) {
      const valStr = row.cells[1] ?? String(row.value)
      label(
        ctx,
        valStr,
        cx,
        Math.max(plot.y + 12, by - 6),
        isPeak ? COLORS.strong : COLORS.muted,
        mono(11),
        'center'
      )
    }

    label(
      ctx,
      shortLabel(row.label, maxLabelChars),
      cx,
      chartY + chartH + 17,
      isPeak ? COLORS.text : COLORS.muted,
      mono(11),
      'center'
    )
  })
}

function drawLineChart(
  ctx: CanvasRenderingContext2D,
  plot: Rect,
  result: QueryResultView,
  grow: number
): void {
  const axisW = 46
  const topPad = 20
  const bottomH = 26
  const chartX = plot.x + axisW
  const chartW = Math.max(40, plot.width - axisW - 14)
  const chartY = plot.y + topPad
  const chartH = Math.max(30, plot.height - topPad - bottomH)
  const scaleMax = niceMax(result.maxValue)

  const ticks = 3
  for (let i = 0; i <= ticks; i += 1) {
    const t = i / ticks
    const gy = chartY + chartH * (1 - t)
    ctx.fillStyle = GRID_LINE
    ctx.fillRect(chartX, Math.round(gy), chartW, 1)
    label(ctx, formatAxisTick(scaleMax * t, result.chartUnit), chartX - 8, gy + 4, COLORS.faint, mono(11), 'right')
  }

  const rows = result.rows
  const baseY = chartY + chartH
  const points = rows.map((row, idx) => {
    const x =
      rows.length === 1
        ? chartX + chartW / 2
        : chartX + 12 + ((chartW - 24) * idx) / (rows.length - 1)
    const y = baseY - (row.value / scaleMax) * chartH * grow
    return { x, y, row }
  })

  if (points.length >= 2) {
    ctx.beginPath()
    ctx.moveTo(points[0].x, baseY)
    for (const pt of points) ctx.lineTo(pt.x, pt.y)
    ctx.lineTo(points[points.length - 1].x, baseY)
    ctx.closePath()
    ctx.fillStyle = LINE_AREA
    ctx.fill()

    ctx.beginPath()
    ctx.moveTo(points[0].x, points[0].y)
    for (let i = 1; i < points.length; i += 1) {
      ctx.lineTo(points[i].x, points[i].y)
    }
    ctx.strokeStyle = COLORS.running
    ctx.lineWidth = 2
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.stroke()
  }

  const stepLabel = points.length > 6 && chartW < 340 ? 2 : 1
  points.forEach((pt, idx) => {
    const isPeak = pt.row.value === result.maxValue
    ctx.beginPath()
    ctx.arc(pt.x, pt.y, isPeak ? 4 : 3.2, 0, Math.PI * 2)
    ctx.fillStyle = isPeak ? COLORS.running : '#111215'
    ctx.fill()
    ctx.strokeStyle = COLORS.running
    ctx.lineWidth = 1.8
    ctx.stroke()

    if (isPeak && grow > 0.45) {
      const valStr = pt.row.cells[1] ?? String(pt.row.value)
      label(ctx, valStr, pt.x, Math.max(plot.y + 12, pt.y - 10), COLORS.strong, mono(11), 'center')
    }

    if (idx % stepLabel === 0 || idx === points.length - 1) {
      label(
        ctx,
        shortLabel(pt.row.label, 8),
        pt.x,
        baseY + 17,
        isPeak ? COLORS.text : COLORS.muted,
        mono(11),
        'center'
      )
    }
  })
}
