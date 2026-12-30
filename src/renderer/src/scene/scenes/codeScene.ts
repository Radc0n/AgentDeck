import {
  COLORS,
  TOKEN_COLORS,
  clamp,
  drawBackground,
  drawCaret,
  drawPanel,
  label,
  mono,
  ui,
  withClip,
  type Rect
} from '../theme'
import type { SceneFactory, SceneFrame } from '../types'
import { createCodeModel, type CodeModel, type PaneView } from './codeModel'
import { drawCheckDrawer, drawCodeBottomStrip } from './codePanels'

const TOP_BAR_H = 38
const TAB_BAR_H = 34
const REMOVED_BG = 'rgba(224, 108, 117, 0.09)'
const REMOVED_BAR = 'rgba(224, 108, 117, 0.72)'
const REMOVED_TEXT = '#8f9296'
const ADDED_BG = 'rgba(124, 201, 143, 0.10)'
const ACTIVE_LINE_BG = 'rgba(122, 167, 255, 0.07)'
const DIVIDER = 'rgba(255, 255, 255, 0.08)'
const SURFACE_ALT = '#111215'
const EDITOR_BG = '#0d0e10'
const TAB_BG = '#15171a'

interface CodeLayout {
  tree: Rect | null
  editorArea: Rect
  panes: readonly [Rect, Rect]
  strip: Rect | null
  codeFontSize: number
  lineHeight: number
}

function computeLayout(frame: SceneFrame): CodeLayout {
  const pad = 12
  const mainTop = TOP_BAR_H
  const mainBottom = Math.max(mainTop + 170, frame.dock.y - 10)
  const mainHeight = Math.min(frame.height - mainTop - pad, mainBottom - mainTop)

  const treeWidth = frame.width >= 1080 ? 228 : frame.width >= 900 ? 182 : 0
  const tree: Rect | null =
    treeWidth > 0 ? { x: 0, y: mainTop, width: treeWidth, height: mainHeight } : null

  const editorX = treeWidth
  const editorW = Math.max(200, frame.width - editorX)
  const editorArea: Rect = { x: editorX, y: mainTop, width: editorW, height: mainHeight }

  const leftW = Math.round(editorW * 0.54)
  const panes: readonly [Rect, Rect] = [
    { x: editorX, y: mainTop, width: leftW, height: mainHeight },
    { x: editorX + leftW, y: mainTop, width: editorW - leftW, height: mainHeight }
  ]

  // Alt panel dock'un karşı tarafına yerleşir (sol veya sağ).
  const dockOnLeft = frame.dock.x + frame.dock.width / 2 < frame.width / 2
  const stripX = dockOnLeft ? frame.dock.x + frame.dock.width + pad : pad
  const stripW = dockOnLeft ? frame.width - stripX - pad : frame.dock.x - pad * 2
  const stripY = frame.dock.y
  const stripH = frame.height - stripY - pad
  const strip: Rect | null =
    stripW >= 220 && stripH >= 110
      ? { x: stripX, y: stripY, width: stripW, height: stripH }
      : null

  const compact = frame.width < 1050 || mainHeight < 340
  return {
    tree,
    editorArea,
    panes,
    strip,
    codeFontSize: compact ? 12 : 13,
    lineHeight: compact ? 19 : 21
  }
}

function truncate(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text
  return maxChars > 1 ? `${text.slice(0, maxChars - 1)}…` : ''
}

export const createCodeScene: SceneFactory = (seed) => {
  const model = createCodeModel(seed)
  const charWidths = new Map<number, number>()

  const getCharWidth = (ctx: CanvasRenderingContext2D, size: number): number => {
    const cached = charWidths.get(size)
    if (cached !== undefined) return cached
    ctx.font = mono(size)
    const width = ctx.measureText('0').width
    charWidths.set(size, width)
    return width
  }

  return {
    input: (kind) => model.input(kind),
    step: (dtMs) => model.step(dtMs),
    isMoving: () => model.isMoving(),
    draw(ctx, frame) {
      drawBackground(ctx, frame)
      const layout = computeLayout(frame)
      const charW = getCharWidth(ctx, layout.codeFontSize)

      drawTopBar(ctx, frame, model)
      if (layout.tree) {
        drawTree(ctx, layout.tree, model)
      }

      const drawerH = Math.min(152, Math.max(114, layout.editorArea.height * 0.32))
      const drawerOffset = drawerH * model.drawerProgress

      drawEditorPane(
        ctx,
        layout.panes[0],
        model.panes[0],
        model.focusedPane === 0,
        layout.codeFontSize,
        layout.lineHeight,
        charW,
        drawerOffset,
        frame.now,
        model.keyPulse > 0,
        model.suggestion,
        model.acceptance
      )
      drawEditorPane(
        ctx,
        layout.panes[1],
        model.panes[1],
        model.focusedPane === 1,
        layout.codeFontSize,
        layout.lineHeight,
        charW,
        drawerOffset,
        frame.now,
        model.keyPulse > 0,
        model.suggestion,
        model.acceptance
      )

      if (model.drawerProgress > 0.005) {
        drawCheckDrawer(ctx, layout.editorArea, drawerH, model)
      }

      // Ana alan alt sınırı
      ctx.fillStyle = DIVIDER
      ctx.fillRect(0, layout.editorArea.y + layout.editorArea.height, frame.width, 1)

      if (layout.strip) {
        drawCodeBottomStrip(ctx, layout.strip, model)
      }
    }
  }
}

function drawTopBar(ctx: CanvasRenderingContext2D, frame: SceneFrame, model: CodeModel): void {
  ctx.fillStyle = SURFACE_ALT
  ctx.fillRect(0, 0, frame.width, TOP_BAR_H)
  ctx.fillStyle = DIVIDER
  ctx.fillRect(0, TOP_BAR_H - 1, frame.width, 1)

  const midY = 24
  ctx.fillStyle = model.phase === 'checks' ? COLORS.done : COLORS.running
  ctx.beginPath()
  ctx.arc(18, 19, 3.5, 0, Math.PI * 2)
  ctx.fill()

  label(ctx, model.scenario.title, 30, midY, COLORS.strong, ui(14, 600))

  if (frame.width >= 920) {
    ctx.font = ui(14, 600)
    const titleW = ctx.measureText(model.scenario.title).width
    const pillX = Math.round(30 + titleW + 14)
    const branchText = model.scenario.branch
    ctx.font = mono(11)
    const pillW = Math.round(ctx.measureText(branchText).width + 18)
    drawPanel(ctx, { x: pillX, y: 9, width: pillW, height: 20 }, '#181b21', DIVIDER, 5)
    label(ctx, branchText, pillX + 9, 22.5, COLORS.muted, mono(11))
  }

  const totalAdded = model.panes[0].addedCount + model.panes[1].addedCount
  const totalRemoved = model.panes[0].removedCount + model.panes[1].removedCount
  let rightX = frame.width - 16

  const checksDone = model.phase === 'checks' && model.checksAllPassed
  const hintText = checksDone
    ? 'checks passed'
    : model.phase === 'checks'
      ? 'running checks…'
      : 'Run checks'
  ctx.font = mono(11)
  const hintW = Math.round(ctx.measureText(hintText).width + 18)
  const hintX = rightX - hintW
  drawPanel(
    ctx,
    { x: hintX, y: 9, width: hintW, height: 20 },
    checksDone ? '#18271e' : model.phase === 'checks' ? '#1c2636' : '#181a1e',
    checksDone
      ? 'rgba(124, 201, 143, 0.5)'
      : model.phase === 'checks'
        ? 'rgba(122, 167, 255, 0.45)'
        : DIVIDER,
    5
  )
  label(
    ctx,
    hintText,
    hintX + 9,
    22.5,
    checksDone ? COLORS.done : model.phase === 'checks' ? COLORS.running : COLORS.muted,
    mono(11)
  )
  rightX = hintX - 14

  const removedStr = `−${totalRemoved}`
  const addedStr = `+${totalAdded}`
  label(ctx, removedStr, rightX, midY, REMOVED_BAR, mono(12), 'right')
  ctx.font = mono(12)
  rightX -= ctx.measureText(removedStr).width + 8
  label(ctx, addedStr, rightX, midY, COLORS.done, mono(12), 'right')
  rightX -= ctx.measureText(addedStr).width + 18

  if (frame.width >= 1020 && model.activeHunkLabel) {
    const hunkText = `hunk ${model.activeHunkIndex + 1}/${model.totalHunks} · ${model.activeHunkLabel}`
    label(ctx, hunkText, rightX, midY, COLORS.muted, mono(11), 'right')
  }
}

function drawTree(ctx: CanvasRenderingContext2D, box: Rect, model: CodeModel): void {
  withClip(ctx, box, () => {
    ctx.fillStyle = SURFACE_ALT
    ctx.fillRect(box.x, box.y, box.width, box.height)
    ctx.fillStyle = DIVIDER
    ctx.fillRect(box.x + box.width - 1, box.y, 1, box.height)

    label(ctx, 'EXPLORER', box.x + 14, box.y + 22, COLORS.faint, mono(11))
    const fileCount = model.scenario.tree.filter((item) => !item.dir).length
    label(ctx, `${fileCount} files`, box.x + box.width - 12, box.y + 22, COLORS.faint, mono(11), 'right')

    const open0 = model.panes[0].name
    const open1 = model.panes[1].name
    const focusedName = model.panes[model.focusedPane].name
    const rowH = 26
    const startY = box.y + 34

    model.scenario.tree.forEach((row, index) => {
      const y = startY + index * rowH
      if (y + rowH > box.y + box.height - 6) return

      const isFocused = !row.dir && row.name === focusedName
      const isSecondary = !row.dir && (row.name === open0 || row.name === open1) && !isFocused

      if (isFocused) {
        ctx.fillStyle = '#1b2029'
        ctx.fillRect(box.x, y, box.width - 1, rowH)
        ctx.fillStyle = COLORS.running
        ctx.fillRect(box.x, y, 2, rowH)
      } else if (isSecondary) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.035)'
        ctx.fillRect(box.x, y, box.width - 1, rowH)
      }

      const indent = box.x + 14 + row.depth * 14
      const textY = y + 17
      if (row.dir) {
        label(ctx, '▾', indent - 1, textY, COLORS.faint, mono(11))
        label(ctx, row.name, indent + 11, textY, COLORS.text, ui(12, 500))
      } else {
        const nameColor = isFocused
          ? COLORS.strong
          : isSecondary
            ? COLORS.text
            : COLORS.muted
        const maxChars = Math.max(8, Math.floor((box.width - (indent - box.x) - 36) / 7.2))
        label(ctx, truncate(row.name, maxChars), indent + 4, textY, nameColor, ui(12, isFocused ? 500 : 400))

        const isVerified = model.verifiedFiles.has(row.name)
        if (isVerified) {
          label(ctx, '✓', box.x + box.width - 12, textY, COLORS.done, mono(12), 'right')
        } else if (row.initialStatus) {
          const statusColor = row.initialStatus === 'A' ? COLORS.done : COLORS.verify
          label(ctx, row.initialStatus, box.x + box.width - 12, textY, statusColor, mono(11), 'right')
        }
      }
    })
  })
}

function drawEditorPane(
  ctx: CanvasRenderingContext2D,
  box: Rect,
  pane: PaneView,
  focused: boolean,
  fontSize: number,
  lineHeight: number,
  charW: number,
  drawerOffset: number,
  now: number,
  stillCaret: boolean,
  suggestion: string,
  acceptance: number
): void {
  withClip(ctx, box, () => {
    ctx.fillStyle = EDITOR_BG
    ctx.fillRect(box.x, box.y, box.width, box.height)

    // Sekme çubuğu
    ctx.fillStyle = TAB_BG
    ctx.fillRect(box.x, box.y, box.width, TAB_BAR_H)
    ctx.fillStyle = DIVIDER
    ctx.fillRect(box.x, box.y + TAB_BAR_H - 1, box.width, 1)

    if (focused) {
      ctx.fillStyle = COLORS.running
      ctx.fillRect(box.x, box.y, box.width, 2)
      ctx.fillStyle = COLORS.running
      ctx.beginPath()
      ctx.arc(box.x + 15, box.y + 17, 3, 0, Math.PI * 2)
      ctx.fill()
    }

    const nameX = focused ? box.x + 25 : box.x + 14
    label(ctx, pane.name, nameX, box.y + 21, focused ? COLORS.strong : COLORS.muted, ui(13, focused ? 600 : 400))
    ctx.font = ui(13, focused ? 600 : 400)
    const nameW = ctx.measureText(pane.name).width

    let statX = nameX + nameW + 12
    if (pane.addedCount > 0) {
      const addStr = `+${pane.addedCount}`
      label(ctx, addStr, statX, box.y + 21, COLORS.done, mono(12))
      ctx.font = mono(12)
      statX += ctx.measureText(addStr).width + 7
    }
    if (pane.removedCount > 0) {
      label(ctx, `−${pane.removedCount}`, statX, box.y + 21, REMOVED_BAR, mono(12))
    }

    if (box.width >= 440) {
      label(ctx, pane.path, box.x + box.width - 14, box.y + 21, COLORS.faint, mono(11), 'right')
    }

    // Kod alanı (alt satır yarım kesilmesin diye satır yüksekliğine hizalanır)
    const bodyTop = box.y + TAB_BAR_H
    const rawBodyH = Math.max(0, box.height - TAB_BAR_H - drawerOffset)
    const snappedH =
      rawBodyH >= lineHeight + 12
        ? Math.floor((rawBodyH - 12) / lineHeight) * lineHeight + 8
        : rawBodyH
    const bodyHeight = Math.max(0, snappedH)
    const bodyRect: Rect = { x: box.x, y: bodyTop, width: box.width, height: bodyHeight }

    withClip(ctx, bodyRect, () => {
      const gutterRight = box.x + 42
      const codeX = box.x + 56 - (focused ? Math.max(0, (pane.caretCol + 3) * charW - (box.width - 70)) : 0)
      const visibleCount = Math.ceil(bodyHeight / lineHeight) + 2
      const maxScroll = Math.max(0, pane.lines.length - Math.max(1, Math.floor(bodyHeight / lineHeight)) + 2)
      const clampedScroll = clamp(pane.scrollLine, 0, maxScroll)
      const firstIdx = Math.max(0, Math.floor(clampedScroll))
      const subOffset = (clampedScroll - firstIdx) * lineHeight
      const lastIdx = Math.min(pane.lines.length, firstIdx + visibleCount)

      ctx.font = mono(fontSize)
      ctx.textAlign = 'left'

      for (let i = firstIdx; i < lastIdx; i += 1) {
        const line = pane.lines[i]
        const top = bodyTop + 6 + (i - firstIdx) * lineHeight - subOffset
        const baseline = top + fontSize + 2
        const isCaretLine = focused && pane.caretLine === i

        if (line.kind === 'added') {
          ctx.fillStyle = ADDED_BG
          ctx.fillRect(box.x, top, box.width, lineHeight)
          ctx.fillStyle = COLORS.done
          ctx.fillRect(box.x + 2, top, 2.5, lineHeight)
        } else if (line.kind === 'removed') {
          ctx.fillStyle = REMOVED_BG
          ctx.fillRect(box.x, top, box.width, lineHeight)
          ctx.fillStyle = REMOVED_BAR
          ctx.fillRect(box.x + 2, top, 2.5, lineHeight)
        } else if (isCaretLine) {
          ctx.fillStyle = ACTIVE_LINE_BG
          ctx.fillRect(box.x, top, box.width, lineHeight)
        }

        // Satır numarası
        ctx.fillStyle = isCaretLine ? COLORS.muted : COLORS.faint
        ctx.textAlign = 'right'
        ctx.fillText(line.number === null ? '−' : String(line.number), gutterRight, baseline)

        // Sözdizimi renklendirmesi
        ctx.textAlign = 'left'
        ctx.save()
        ctx.beginPath()
        ctx.rect(box.x + 54, top, box.width - 64, lineHeight)
        ctx.clip()
        let tx = codeX
        ctx.save()
        if (focused && line.kind === 'added') ctx.globalAlpha *= 1 - acceptance * 0.65
        for (const token of line.tokens) {
          if (tx > box.x + box.width - 10) break
          ctx.fillStyle = line.kind === 'removed' ? REMOVED_TEXT : TOKEN_COLORS[token.kind]
          ctx.fillText(token.text, tx, baseline)
          tx += token.text.length * charW
        }

        ctx.restore()
        if (isCaretLine) {
          ctx.save()
          ctx.globalAlpha *= 0.5
          ctx.fillStyle = COLORS.faint
          ctx.fillText(suggestion, codeX + pane.caretCol * charW, baseline)
          ctx.restore()
          const caretX = codeX + pane.caretCol * charW
          drawCaret(ctx, caretX, top + 2, lineHeight - 4, now, stillCaret, COLORS.running)
        }
        ctx.restore()
      }

      // İnce kaydırma çubuğu
      if (pane.lines.length > Math.floor(bodyHeight / lineHeight)) {
        const trackH = Math.max(20, bodyHeight - 16)
        const thumbH = Math.max(24, trackH * (bodyHeight / (pane.lines.length * lineHeight)))
        const ratio = maxScroll > 0 ? clampedScroll / maxScroll : 0
        const thumbY = bodyTop + 8 + ratio * (trackH - thumbH)
        ctx.fillStyle = 'rgba(255, 255, 255, 0.14)'
        ctx.fillRect(box.x + box.width - 6, thumbY, 3, thumbH)
      }
    })

    // Bölme çizgisi
    ctx.fillStyle = DIVIDER
    ctx.fillRect(box.x, box.y, 1, box.height)
  })
}
