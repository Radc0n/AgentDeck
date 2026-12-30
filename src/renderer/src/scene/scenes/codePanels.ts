import { COLORS, drawPanel, label, mono, ui, withClip, type Rect } from '../theme'
import type { CodeModel } from './codeModel'

const DIVIDER = 'rgba(255, 255, 255, 0.08)'
const SURFACE_ALT = '#111215'
const DRAWER_BG = '#13161c'

function truncate(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text
  return maxChars > 1 ? `${text.slice(0, maxChars - 1)}…` : ''
}

/** Düzenleyici içinden yukarı kayan kontrol ve test çekmecesi. */
export function drawCheckDrawer(
  ctx: CanvasRenderingContext2D,
  editorArea: Rect,
  drawerH: number,
  model: CodeModel
): void {
  const y = editorArea.y + editorArea.height - drawerH * model.drawerProgress
  const box: Rect = { x: editorArea.x, y, width: editorArea.width, height: drawerH }

  withClip(ctx, editorArea, () => {
    ctx.fillStyle = DRAWER_BG
    ctx.fillRect(box.x, box.y, box.width, box.height)
    ctx.fillStyle = model.checksAllPassed ? 'rgba(124, 201, 143, 0.55)' : 'rgba(122, 167, 255, 0.5)'
    ctx.fillRect(box.x, box.y, box.width, 1.5)

    const padX = 18
    label(ctx, 'CHECKS', box.x + padX, box.y + 23, model.checksAllPassed ? COLORS.done : COLORS.running, mono(11))
    label(ctx, `${model.panes[0].name}  ·  ${model.panes[1].name}`, box.x + padX + 62, box.y + 23, COLORS.muted, mono(11))

    const passedCount = model.checks.filter((c) => c.status === 'passed').length
    const statusText = model.checksAllPassed
      ? `${passedCount}/${model.checks.length} passed · switching file`
      : `${passedCount}/${model.checks.length} passed · running suite…`
    label(
      ctx,
      statusText,
      box.x + box.width - padX,
      box.y + 23,
      model.checksAllPassed ? COLORS.done : COLORS.running,
      mono(11),
      'right'
    )

    const rowStart = box.y + 40
    const rowH = Math.min(34, (drawerH - 46) / Math.max(1, model.checks.length))
    const barW = Math.min(260, Math.max(90, box.width * 0.28))

    model.checks.forEach((check, idx) => {
      const ry = rowStart + idx * rowH
      const midY = ry + rowH * 0.62

      if (idx > 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.04)'
        ctx.fillRect(box.x + padX, ry, box.width - padX * 2, 1)
      }

      if (check.status === 'passed') {
        label(ctx, '✓', box.x + padX, midY, COLORS.done, mono(12))
      } else {
        ctx.fillStyle = check.status === 'running' ? COLORS.running : COLORS.queued
        ctx.beginPath()
        ctx.arc(box.x + padX + 4, midY - 4, 3.2, 0, Math.PI * 2)
        ctx.fill()
      }

      label(
        ctx,
        check.spec.name,
        box.x + padX + 20,
        midY,
        check.status === 'queued' ? COLORS.muted : COLORS.text,
        ui(12, 500)
      )
      if (box.width >= 600) {
        label(ctx, check.spec.command, box.x + padX + 112, midY, COLORS.faint, mono(11))
      }

      const rightTextX = box.x + box.width - padX
      const resultStr =
        check.status === 'passed'
          ? check.spec.result
          : check.status === 'running'
            ? `${Math.round(check.progress * 100)}%`
            : 'queued'
      label(
        ctx,
        resultStr,
        rightTextX,
        midY,
        check.status === 'passed' ? COLORS.done : check.status === 'running' ? COLORS.running : COLORS.faint,
        mono(11),
        'right'
      )

      const barX = rightTextX - 104 - barW
      if (barX > box.x + 210) {
        ctx.fillStyle = '#20242c'
        ctx.beginPath()
        ctx.roundRect(barX, midY - 6, barW, 5, 2.5)
        ctx.fill()
        if (check.progress > 0) {
          ctx.fillStyle = check.status === 'passed' ? COLORS.done : COLORS.running
          ctx.beginPath()
          ctx.roundRect(barX, midY - 6, Math.max(5, barW * check.progress), 5, 2.5)
          ctx.fill()
        }
      }
    })
  })
}

/** Dock yanındaki aktif değişiklikler ve son kontrol geçmişi şeridi. */
export function drawCodeBottomStrip(
  ctx: CanvasRenderingContext2D,
  strip: Rect,
  model: CodeModel
): void {
  const twoCols = strip.width >= 620
  const gap = 12
  const leftW = twoCols ? Math.round((strip.width - gap) * 0.54) : strip.width
  const leftCard: Rect = { x: strip.x, y: strip.y, width: leftW, height: strip.height }

  drawPanel(ctx, leftCard, SURFACE_ALT, DIVIDER, 8)
  withClip(ctx, leftCard, () => {
    label(ctx, 'ACTIVE CHANGES', leftCard.x + 16, leftCard.y + 24, COLORS.faint, mono(11))
    label(
      ctx,
      `${model.completedHunks}/${model.totalHunks} blocks`,
      leftCard.x + leftCard.width - 16,
      leftCard.y + 24,
      COLORS.muted,
      mono(11),
      'right'
    )

    const hunks = model.scenario.hunks
    const rowH = Math.min(30, (leftCard.height - 44) / Math.max(1, Math.min(5, hunks.length)))
    hunks.slice(0, 5).forEach((hunk, idx) => {
      const y = leftCard.y + 38 + idx * rowH
      const midY = y + rowH * 0.62
      const done =
        idx < model.activeHunkIndex ||
        (idx === model.activeHunkIndex && model.completedHunks > idx)
      const active = idx === model.activeHunkIndex && !done

      ctx.fillStyle = done ? COLORS.done : active ? COLORS.running : COLORS.queued
      ctx.beginPath()
      ctx.arc(leftCard.x + 20, midY - 4, 3, 0, Math.PI * 2)
      ctx.fill()

      const fileName = model.scenario.files[hunk.pane].name
      const maxLabel = Math.max(12, Math.floor((leftCard.width - 175) / 7))
      label(
        ctx,
        truncate(hunk.label, maxLabel),
        leftCard.x + 32,
        midY,
        active ? COLORS.strong : done ? COLORS.text : COLORS.muted,
        ui(12, active ? 500 : 400)
      )

      label(
        ctx,
        fileName,
        leftCard.x + leftCard.width - 16,
        midY,
        active ? COLORS.running : COLORS.faint,
        mono(11),
        'right'
      )
    })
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
    label(ctx, 'CHECK HISTORY', rightCard.x + 16, rightCard.y + 24, COLORS.faint, mono(11))
    const historyStatus =
      model.phase === 'checks' ? (model.checksAllPassed ? 'all passed' : 'verifying…') : 'all green'
    label(
      ctx,
      historyStatus,
      rightCard.x + rightCard.width - 16,
      rightCard.y + 24,
      model.phase === 'checks' && !model.checksAllPassed ? COLORS.running : COLORS.done,
      mono(11),
      'right'
    )

    const items = model.recentRuns.slice(0, 4)
    const rowH = Math.min(36, (rightCard.height - 44) / Math.max(1, items.length))
    items.forEach((item, idx) => {
      const y = rightCard.y + 38 + idx * rowH
      const midY = y + rowH * 0.58
      label(ctx, '✓', rightCard.x + 16, midY, COLORS.done, mono(12))
      const maxTitle = Math.max(12, Math.floor((rightCard.width - 160) / 7.5))
      label(
        ctx,
        truncate(item.title, maxTitle),
        rightCard.x + 32,
        midY,
        idx === 0 ? COLORS.text : COLORS.muted,
        ui(12, 500)
      )
      label(
        ctx,
        item.summary,
        rightCard.x + rightCard.width - 16,
        midY,
        COLORS.faint,
        mono(11),
        'right'
      )
    })
  })
}
