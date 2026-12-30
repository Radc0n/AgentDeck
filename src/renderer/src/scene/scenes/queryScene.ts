import {
  COLORS,
  TOKEN_COLORS,
  clamp,
  drawBackground,
  drawCaret,
  drawPanel,
  label,
  lerp,
  mono,
  ui,
  withClip,
  type Rect
} from '../theme'
import type { SceneFactory, SceneFrame } from '../types'
import { drawQueryChart } from './queryCharts'
import { QUERY_SCHEMA } from './queryData'
import { createQueryModel, type QueryModel } from './queryModel'
import { drawQueryBottomStrip, drawResultTable } from './queryPanels'

const TOP_BAR_H = 38
const SURFACE_ALT = '#111215'
const EDITOR_BG = '#0d0e11'
const HEADER_BG = '#15171b'
const DIVIDER = 'rgba(255, 255, 255, 0.08)'

interface QueryLayout {
  schema: Rect | null
  editor: Rect
  table: Rect
  chart: Rect
  strip: Rect | null
  sqlFontSize: number
  sqlLineHeight: number
}

function computeLayout(frame: SceneFrame): QueryLayout {
  const pad = 12
  const gap = 12
  const mainTop = TOP_BAR_H + 10
  const mainBottom = Math.max(mainTop + 180, frame.dock.y - pad)
  const mainH = Math.min(frame.height - mainTop - pad, mainBottom - mainTop)

  const dockOnLeft = frame.dock.x + frame.dock.width / 2 < frame.width / 2
  const besideX = dockOnLeft ? frame.dock.x + frame.dock.width + pad : pad
  const besideW = dockOnLeft ? frame.width - besideX - pad : frame.dock.x - pad * 2
  const besideRect: Rect = {
    x: besideX,
    y: frame.dock.y,
    width: Math.max(0, besideW),
    height: Math.max(0, frame.height - frame.dock.y - pad)
  }

  // Küçük pencerelerde (örn. 800x500) düzenleyici ve tablo üstte, grafik dock yanında yer alır.
  if (mainH < 410 || frame.width < 940) {
    const halfW = Math.floor((frame.width - pad * 2 - gap) / 2)
    return {
      schema: null,
      editor: { x: pad, y: mainTop, width: halfW, height: mainH },
      table: { x: pad + halfW + gap, y: mainTop, width: frame.width - pad * 2 - gap - halfW, height: mainH },
      chart: besideRect,
      strip: null,
      sqlFontSize: 12,
      sqlLineHeight: 19
    }
  }

  const schemaW = frame.width >= 1220 ? 224 : 186
  const schema: Rect = { x: pad, y: mainTop, width: schemaW, height: mainH }

  const workX = pad + schemaW + gap
  const workW = frame.width - workX - pad
  const editorH = Math.round(clamp(mainH * 0.38, 178, 240))
  const editor: Rect = { x: workX, y: mainTop, width: workW, height: editorH }

  const resY = mainTop + editorH + gap
  const resH = mainH - editorH - gap
  const tableW = Math.round((workW - gap) * 0.51)
  const table: Rect = { x: workX, y: resY, width: tableW, height: resH }
  const chart: Rect = { x: workX + tableW + gap, y: resY, width: workW - gap - tableW, height: resH }

  const strip: Rect | null =
    besideRect.width >= 240 && besideRect.height >= 110 ? besideRect : null

  return {
    schema,
    editor,
    table,
    chart,
    strip,
    sqlFontSize: frame.width < 1100 ? 12 : 13,
    sqlLineHeight: frame.width < 1100 ? 19 : 21
  }
}


export const createQueryScene: SceneFactory = (seed) => {
  const model = createQueryModel(seed)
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
      const charW = getCharWidth(ctx, layout.sqlFontSize)
      const resultAlpha = lerp(1, 0.52, model.dimProgress)

      drawTopBar(ctx, frame, model)
      if (layout.schema) {
        drawSchemaList(ctx, layout.schema, model)
      }
      drawSqlEditor(ctx, layout.editor, model, layout.sqlFontSize, layout.sqlLineHeight, charW, frame.now)
      drawResultTable(ctx, layout.table, model, resultAlpha)

      drawPanel(ctx, layout.chart, SURFACE_ALT, DIVIDER, 8)
      drawQueryChart(ctx, layout.chart, model.result, model.chartGrow, resultAlpha)

      if (layout.strip) {
        drawQueryBottomStrip(ctx, layout.strip, model, resultAlpha)
      }
    }
  }
}

function drawTopBar(ctx: CanvasRenderingContext2D, frame: SceneFrame, model: QueryModel): void {
  ctx.fillStyle = SURFACE_ALT
  ctx.fillRect(0, 0, frame.width, TOP_BAR_H)
  ctx.fillStyle = DIVIDER
  ctx.fillRect(0, TOP_BAR_H - 1, frame.width, 1)

  const midY = 24
  ctx.fillStyle = COLORS.done
  ctx.beginPath()
  ctx.arc(18, 19, 3.5, 0, Math.PI * 2)
  ctx.fill()

  label(ctx, 'SQL Workbench', 30, midY, COLORS.strong, ui(14, 600))

  if (frame.width >= 900) {
    const dbText = 'prod-replica · jobqueue_v4'
    ctx.font = mono(11)
    const pillW = Math.round(ctx.measureText(dbText).width + 18)
    drawPanel(ctx, { x: 146, y: 9, width: pillW, height: 20 }, '#181b21', DIVIDER, 5)
    label(ctx, dbText, 155, 22.5, COLORS.muted, mono(11))
  }

  let rightX = frame.width - 14
  const runText = model.running ? 'running query…' : 'Run'
  ctx.font = mono(11)
  const btnW = Math.round(ctx.measureText(runText).width + 18)
  const btnX = rightX - btnW
  drawPanel(
    ctx,
    { x: btnX, y: 9, width: btnW, height: 20 },
    model.running ? '#1d293d' : '#181a1e',
    model.running ? 'rgba(122, 167, 255, 0.5)' : DIVIDER,
    5
  )
  label(ctx, runText, btnX + 9, 22.5, model.running ? COLORS.running : COLORS.muted, mono(11))
  rightX = btnX - 14

  if (frame.width >= 960) {
    label(ctx, model.activeQuery.title, rightX, midY, COLORS.muted, ui(12), 'right')
  }
}

function drawSchemaList(ctx: CanvasRenderingContext2D, box: Rect, model: QueryModel): void {
  drawPanel(ctx, box, SURFACE_ALT, DIVIDER, 8)
  withClip(ctx, box, () => {
    label(ctx, 'SCHEMA', box.x + 14, box.y + 24, COLORS.faint, mono(11))
    label(ctx, '6 tables', box.x + box.width - 14, box.y + 24, COLORS.faint, mono(11), 'right')

    let y = box.y + 42
    for (const table of QUERY_SCHEMA) {
      if (y > box.y + box.height - 20) break
      const active = model.activeTables.has(table.name)

      if (active) {
        ctx.fillStyle = 'rgba(122, 167, 255, 0.08)'
        ctx.fillRect(box.x + 1, y - 15, box.width - 2, 24)
        ctx.fillStyle = COLORS.running
        ctx.fillRect(box.x + 1, y - 15, 2, 24)
      }

      label(ctx, active ? '▾' : '▸', box.x + 12, y, active ? COLORS.running : COLORS.faint, mono(11))
      label(ctx, table.name, box.x + 25, y, active ? COLORS.strong : COLORS.text, mono(12))
      label(ctx, table.rowsLabel, box.x + box.width - 12, y, COLORS.faint, mono(11), 'right')
      y += 24

      if (active) {
        for (const col of table.columns) {
          if (y > box.y + box.height - 14) break
          label(ctx, col.name, box.x + 28, y, COLORS.muted, mono(11))
          label(ctx, col.type, box.x + box.width - 12, y, COLORS.faint, mono(11), 'right')
          y += 20
        }
        y += 6
      } else {
        y += 4
      }
    }
  })
}

function drawSqlEditor(
  ctx: CanvasRenderingContext2D,
  box: Rect,
  model: QueryModel,
  fontSize: number,
  lineHeight: number,
  charW: number,
  now: number
): void {
  drawPanel(ctx, box, EDITOR_BG, DIVIDER, 8)
  withClip(ctx, box, () => {
    const headerH = 34
    ctx.fillStyle = HEADER_BG
    ctx.fillRect(box.x, box.y, box.width, headerH)
    ctx.fillStyle = DIVIDER
    ctx.fillRect(box.x, box.y + headerH - 1, box.width, 1)

    // Odaklı düzenleyici üst vurgusu
    ctx.fillStyle = COLORS.running
    ctx.fillRect(box.x, box.y, box.width, 2)

    label(ctx, 'query.sql', box.x + 16, box.y + 22, COLORS.strong, ui(13, 600))
    label(ctx, model.activeQuery.title, box.x + 92, box.y + 22, COLORS.muted, ui(12))

    const rightTag = model.running
      ? 'executing…'
      : model.executedCurrent
        ? 'executed'
        : model.editorComplete
          ? 'ready'
          : 'editing'
    const tagColor = model.running
      ? COLORS.running
      : model.executedCurrent
        ? COLORS.done
        : model.editorComplete
          ? COLORS.done
          : COLORS.faint
    label(ctx, rightTag, box.x + box.width - 14, box.y + 22, tagColor, mono(11), 'right')

    const bodyTop = box.y + headerH + 8
    const bodyH = box.height - headerH - 16
    const maxVisible = Math.max(1, Math.floor(bodyH / lineHeight))
    const lines = model.editorLines
    const startLine = Math.max(0, model.caretLine - maxVisible + 2)
    const gutterRight = box.x + 36
    const codeX = box.x + 48 - Math.max(0, (model.caretCol + 3) * charW - (box.width - 62))

    // Boş satırlarda soluk oluk numaraları (gerçek SQL düzenleyici hissi)
    const gutterSlots = Math.min(maxVisible, Math.max(lines.length, 8))
    ctx.font = mono(fontSize)
    for (let g = lines.length - startLine; g < gutterSlots; g += 1) {
      const top = bodyTop + g * lineHeight
      ctx.textAlign = 'right'
      ctx.fillStyle = 'rgba(111, 114, 115, 0.35)'
      ctx.fillText(String(startLine + g + 1), gutterRight, top + fontSize + 1)
    }

    for (let i = startLine; i < Math.min(lines.length, startLine + maxVisible); i += 1) {
      const row = lines[i]
      const top = bodyTop + (i - startLine) * lineHeight
      const baseline = top + fontSize + 1
      const isCaretLine = i === model.caretLine

      if (isCaretLine) {
        ctx.fillStyle = 'rgba(122, 167, 255, 0.06)'
        ctx.fillRect(box.x + 1, top - 1, box.width - 2, lineHeight)
      }

      ctx.textAlign = 'right'
      ctx.fillStyle = isCaretLine ? COLORS.muted : COLORS.faint
      ctx.fillText(String(i + 1), gutterRight, baseline)

      ctx.textAlign = 'left'
      ctx.save()
      ctx.beginPath()
      ctx.rect(box.x + 46, top, box.width - 58, lineHeight)
      ctx.clip()
      let tx = codeX
      ctx.save()
      ctx.globalAlpha *= 1 - model.acceptance * 0.65
      for (const token of row.tokens) {
        if (tx > box.x + box.width - 14) break
        ctx.fillStyle = TOKEN_COLORS[token.kind]
        ctx.fillText(token.text, tx, baseline)
        tx += token.text.length * charW
      }

      ctx.restore()
      if (isCaretLine) {
        ctx.fillStyle = COLORS.faint
        ctx.save()
        ctx.globalAlpha *= 0.5
        ctx.fillText(model.suggestion, codeX + model.caretCol * charW, baseline)
        ctx.restore()
        const caretX = codeX + model.caretCol * charW
        drawCaret(ctx, caretX, top + 1, lineHeight - 4, now, model.keyPulse > 0, COLORS.running)
      }
      ctx.restore()
    }

    // Enter sonrası ince ilerleme çizgisi
    if (model.progressBar > 0) {
      const barY = box.y + box.height - 3
      ctx.fillStyle = '#1f2633'
      ctx.fillRect(box.x, barY, box.width, 3)
      ctx.fillStyle = COLORS.running
      ctx.fillRect(box.x, barY, box.width * model.progressBar, 3)
    }
  })
}
