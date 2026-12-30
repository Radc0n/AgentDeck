import { drawHeaderFade } from './sceneHeaderFade'
import {
  COLORS,
  clamp,
  drawBackground,
  drawPanel,
  label,
  lerp,
  mono,
  ui,
  type Rect
} from '../theme'
import type { SceneFactory, SceneFrame } from '../types'
import { computeCardRect, createCardLayoutCache, drawCardTether, drawNoteCard } from './notesCard'
import { NOTE_CLUSTERS } from './notesData'
import {
  drawGraph,
  toScreenX,
  toScreenY,
  type GraphDrawCache,
  type ViewportTransform
} from './notesGraphDraw'
import { createNotesModel, type NotesModel } from './notesModel'

/** Aktif notun ekranın hangi tarafında kart açacağını sabitlenmiş durumdan okur. */
function preferCardOnLeft(frame: SceneFrame, model: NotesModel): boolean {
  const dockOnLeft = frame.dock.x + frame.dock.width * 0.5 < frame.width * 0.5
  if (frame.width >= 1100 && frame.height >= 640) return model.cardOnLeft
  return !dockOnLeft
}

function getViewport(frame: SceneFrame, model: NotesModel, cardLeft: boolean): ViewportTransform {
  const baseScale = clamp(Math.min(frame.width / 1500, frame.height / 840), 0.55, 1.02)
  const scale = baseScale * model.cameraZoom

  // Yakınlaştıkça odak düğümü kartın ters yanındaki ferah alana yerleşir.
  const zoomBlend = clamp((model.cameraZoom - 0.94) / (1.74 - 0.94))
  const overviewX = frame.width * 0.5
  const overviewY = frame.height * 0.46
  const focusX = cardLeft ? frame.width * 0.62 : frame.width * 0.36
  const focusY = frame.height * 0.41

  const cx = lerp(overviewX, focusX, zoomBlend)
  const cy = lerp(overviewY, focusY, zoomBlend)
  return {
    ox: cx - model.cameraX * scale,
    oy: cy - model.cameraY * scale,
    scale
  }
}

/** Tek fill çağrısında çizilen sakin nokta ızgarası ve küme adları. */
function drawBackdrop(ctx: CanvasRenderingContext2D, frame: SceneFrame, vp: ViewportTransform): void {
  drawBackground(ctx, frame, false)

  const step = 52
  const sx = ((vp.ox % step) + step) % step
  const sy = ((vp.oy % step) + step) % step
  ctx.fillStyle = 'rgba(255, 255, 255, 0.055)'
  ctx.beginPath()
  for (let x = sx; x < frame.width; x += step) {
    for (let y = sy; y < frame.height; y += step) ctx.rect(x, y, 1.3, 1.3)
  }
  ctx.fill()

  ctx.save()
  ctx.font = mono(11)
  ctx.textAlign = 'center'
  ctx.fillStyle = 'rgba(255, 255, 255, 0.085)'
  for (let i = 0; i < NOTE_CLUSTERS.length; i++) {
    const c = NOTE_CLUSTERS[i]
    const cx = toScreenX(c.cx, vp)
    const cy = toScreenY(c.cy, vp)
    if (cx < -80 || cx > frame.width + 80 || cy < -40 || cy > frame.height + 40) continue
    ctx.fillText(c.name.toUpperCase(), cx, cy)
  }
  ctx.restore()
}

/** Sağ üstte dinamik ölçümlü, çakışmasız küme göstergesi. */
function drawLegend(ctx: CanvasRenderingContext2D, frame: SceneFrame, legendWidths: number[]): Rect | null {
  if (frame.width < 1060 || frame.height < 620) return null
  if (legendWidths.length === 0) {
    ctx.font = mono(11)
    for (const c of NOTE_CLUSTERS) legendWidths.push(Math.ceil(ctx.measureText(c.name).width))
  }
  const gap = 16
  const dotSpace = 11
  let totalW = 28
  for (let i = 0; i < legendWidths.length; i++) {
    totalW += dotSpace + legendWidths[i] + (i < legendWidths.length - 1 ? gap : 0)
  }

  const height = 32
  const x = frame.width - totalW - 24
  const y = 20
  drawPanel(ctx, { x, y, width: totalW, height }, 'rgba(16, 18, 21, 0.88)', '#262a31', 7)

  let cx = x + 14
  for (let i = 0; i < NOTE_CLUSTERS.length; i++) {
    const c = NOTE_CLUSTERS[i]
    ctx.fillStyle = c.hub
    ctx.beginPath()
    ctx.arc(cx + 3, y + 16, 3, 0, Math.PI * 2)
    ctx.fill()
    label(ctx, c.name, cx + dotSpace, y + 20, COLORS.muted, mono(11))
    cx += dotSpace + legendWidths[i] + gap
  }
  return { x, y, width: totalW, height }
}

export const createNotesScene: SceneFactory = (seed) => {
  const model = createNotesModel(seed)
  const graphCache: GraphDrawCache = { widths: new Map(), highlightSet: new Set(), blocked: [], sx: [], sy: [], sr: [] }
  const cardCache = createCardLayoutCache()
  const legendWidths: number[] = []

  return {
    input: (kind) => model.input(kind),
    step: (dtMs) => model.step(dtMs),
    isMoving: () => model.isMoving(),
    draw(ctx, frame) {
      const cardLeft = preferCardOnLeft(frame, model)
      const vp = getViewport(frame, model, cardLeft)
      const activeNode = model.nodes[model.activeId]
      const activeSx = activeNode ? toScreenX(activeNode.x, vp) : undefined
      const activeSy = activeNode ? toScreenY(activeNode.y, vp) : undefined
      const cardRect = computeCardRect(frame, activeSx, activeSy, cardLeft)

      drawBackdrop(ctx, frame, vp)
      const legendRect = drawLegend(ctx, frame, legendWidths)
      drawGraph(ctx, frame, model, vp, cardRect, legendRect, graphCache)
      if (legendRect) {
        drawHeaderFade(ctx, legendRect)
        drawLegend(ctx, frame, legendWidths)
      }

      if (activeNode && activeSx !== undefined && activeSy !== undefined && model.cardProgress > 0.02) {
        drawCardTether(ctx, activeSx, activeSy, cardRect, model.cardProgress)
        drawNoteCard(ctx, frame, model, cardRect, activeSx, activeSy, cardCache)
      }

      // Seçilen notun çevresinde tek bir yumuşak halka.
      const selected = model.nodes[model.hoveredId]
      if (selected && model.clickRing > 0) {
        ctx.save()
        ctx.strokeStyle = `rgba(122, 167, 255, ${(model.clickRing * 0.65).toFixed(3)})`
        ctx.lineWidth = 1.4
        ctx.beginPath()
        ctx.arc(toScreenX(selected.x, vp), toScreenY(selected.y, vp), 10 + (1 - model.clickRing) * 18, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
      }

      drawHeaderFade(ctx, { x: 14, y: 12, width: 350, height: 58 })
      label(ctx, 'Knowledge graph', 26, 36, COLORS.strong, ui(17, 600))
      label(
        ctx,
        `${model.nodes.length} notes  ·  ${model.edges.length} links  ·  ${NOTE_CLUSTERS.length} clusters`,
        26,
        57,
        COLORS.muted,
        mono(11)
      )
    }
  }
}
