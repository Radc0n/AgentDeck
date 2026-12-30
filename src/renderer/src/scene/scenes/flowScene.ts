import { COLORS, clamp, drawBackground, drawEdge, drawPanel, label, mono, ui } from '../theme'
import type { SceneFactory, SceneFrame } from '../types'
import { createFlowModel, type FlowModel } from './flowModel'
import { drawFlowEditor, flowEditorRect } from './flowEditor'
import type { FlowNode } from './flowData'
function point(node: FlowNode, model: FlowModel, frame: SceneFrame): { x: number; y: number } {
  return { x: node.x - model.cameraX + frame.width / 2, y: node.y - model.cameraY + frame.height * .42 }
}
export function drawFlowMap(ctx: CanvasRenderingContext2D, model: FlowModel, frame: SceneFrame, layer: 'all' | 'static' | 'dynamic' = 'all'): void {
  const offsetX = frame.width / 2 - model.cameraX, offsetY = frame.height * .42 - model.cameraY
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 92, frame.width, frame.height - 92)
  ctx.rect(frame.dock.x - 10, frame.dock.y - 10, frame.dock.width + 20, frame.dock.height + 20)
  ctx.clip('evenodd')
  if (layer !== 'dynamic') {
  ctx.fillStyle = COLORS.dot
  for (let x = 14; x < frame.width; x += 56) {
    for (let y = 110; y < frame.height; y += 56) ctx.fillRect(x, y, 1, 1)
  }
  for (const region of model.regions) {
    const x = region.x + offsetX - 22, y = region.y + offsetY - 20
    if (x > frame.width || x + region.width < 0 || y > frame.height || y + region.height < 92) continue
    ctx.strokeStyle = '#202328'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.roundRect(x, y, region.width, region.height, 14)
    ctx.stroke()
    label(ctx, region.name, x + 22, y + 32, region.stage >= 0 ? COLORS.running : COLORS.muted, mono(12))
    label(ctx, region.detail, x + 22, y + 54, COLORS.faint, ui(12))
    label(ctx, region.stage >= 0 ? `${String(region.route.indexOf(region.stage) + 1).padStart(2, '0')} / ${region.nodes.length}  ·  in progress` : 'waiting for work', x + 690, y + 32, COLORS.faint, mono(11), 'right')
  }
  }
  for (const edge of model.edges) {
    const fromPoint = point(edge.from, model, frame), toPoint = point(edge.to, model, frame)
    if (Math.max(fromPoint.x, toPoint.x) + 158 < 0 || Math.min(fromPoint.x, toPoint.x) > frame.width || Math.max(fromPoint.y, toPoint.y) + 64 < 92 || Math.min(fromPoint.y, toPoint.y) > frame.height) continue
    const from = { x: fromPoint.x + 158, y: fromPoint.y + 32 }, to = { x: toPoint.x, y: toPoint.y + 32 }
    const region = model.regions[edge.from.region], active = region.stage >= 0 && edge.from.id === region.nodes[region.stage]?.id
    const retrying = region.returning >= 0 && edge.from.id === region.nodes[region.failedNode]?.id && edge.to.kind === 'agent'
    if (layer !== 'dynamic') {
    if (to.x < from.x && !edge.long) {
      ctx.strokeStyle = retrying ? COLORS.verify : '#373c44'
      ctx.beginPath()
      ctx.moveTo(from.x, from.y)
      ctx.bezierCurveTo(from.x, from.y + 115, to.x, to.y + 115, to.x, to.y)
      ctx.stroke()
    } else {
      drawEdge(ctx, from, to, active ? '#536889' : edge.long ? '#30343b' : '#373c44', edge.long ? 1 : 1.3)
    }
    }
    if (active && layer !== 'static') {
      const progress = (model.time % 4800) / 4800, remaining = 1 - progress, middle = (from.x + to.x) / 2
      const x = remaining*remaining*remaining*from.x + 3*remaining*remaining*progress*middle + 3*remaining*progress*progress*middle + progress*progress*progress*to.x
      const y = remaining*remaining*remaining*from.y + 3*remaining*remaining*progress*from.y + 3*remaining*progress*progress*to.y + progress*progress*progress*to.y
      ctx.fillStyle = COLORS.running
      ctx.beginPath()
      ctx.arc(x, y, 3, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  for (const node of model.nodes) {
    const position = point(node, model, frame)
    if (position.x > frame.width || position.x + 158 < 0 || position.y > frame.height || position.y + 64 < 92) continue
    const region = model.regions[node.region], index = region.nodes.indexOf(node), active = index === region.stage, done = region.route.indexOf(region.stage) > region.route.indexOf(index)
    if (layer !== 'dynamic') {
    drawPanel(ctx, { x: position.x, y: position.y, width: 158, height: 64 }, active ? '#1a2230' : '#141619', index === region.failedNode ? '#735d35' : active ? '#50678d' : '#30343a', 7)
    ctx.fillStyle = index === region.failedNode ? COLORS.verify : index === region.skippedNode ? COLORS.queued : active ? COLORS.running : done ? COLORS.done : COLORS.faint
    ctx.beginPath()
    ctx.arc(position.x + 14, position.y + 17, 3, 0, Math.PI * 2)
    ctx.fill()
    label(ctx, index === region.failedNode ? 'RETRY CHECK' : index === region.skippedNode ? 'SKIPPED' : node.kind.toUpperCase(), position.x + 25, position.y + 21, active ? COLORS.running : COLORS.faint, mono(11))
    label(ctx, node.title, position.x + 12, position.y + 43, COLORS.text, ui(12))
    }
    if (active && layer !== 'static') {
      ctx.fillStyle = '#2c3a50'
      ctx.fillRect(position.x + 12, position.y + 54, 134, 2)
      ctx.fillStyle = COLORS.running
      ctx.fillRect(position.x + 12, position.y + 54, 134 * clamp(region.elapsed / region.duration), 2)
    }
  }
  if (model.wave > 0 && layer !== 'static') {
    const position = point(model.waveNode, model, frame)
    ctx.globalAlpha = model.wave * .5
    ctx.strokeStyle = COLORS.running
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(position.x + 79, position.y + 32, (1 - model.wave) * 500 + 20, 0, Math.PI * 2)
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  ctx.restore()
}
function drawMinimap(ctx: CanvasRenderingContext2D, model: FlowModel, frame: SceneFrame): void {
  const compact = frame.height < 620
  const width = compact ? 272 : 304
  const x = frame.width - width - 24
  const y = compact ? 12 : 24
  const height = compact ? 80 : 160
  drawPanel(ctx, { x, y, width, height }, '#101215', '#30343a', 8)
  if (!compact) label(ctx, 'WORKSPACE', x + 14, y + 22, COLORS.muted, mono(11))
  const baseY = y + (compact ? 7 : 36)
  const cellWidth = (width - 28) / 3
  const cellHeight = compact ? 21 : 35
  for (let index = 0; index < model.regions.length; index++) {
    const region = model.regions[index]
    const regionX = x + 14 + index % 3 * cellWidth
    const regionY = baseY + Math.floor(index / 3) * cellHeight
    ctx.fillStyle = region.stage >= 0 ? '#24334b' : '#202429'
    ctx.fillRect(regionX, regionY, cellWidth - 7, cellHeight - 5)
    label(ctx, region.name, regionX + 6, regionY + (compact ? 12 : 19), region.stage >= 0 ? COLORS.running : COLORS.faint, ui(11))
  }
  const scaleX = cellWidth / 1380
  const scaleY = cellHeight / 780
  ctx.save()
  ctx.beginPath()
  ctx.rect(x + 6, baseY - 3, width - 12, height - (compact ? 10 : 40))
  ctx.clip()
  ctx.strokeStyle = '#8c9bb2'
  ctx.strokeRect(x + 14 + (model.cameraX - frame.width / 2) * scaleX, baseY + (model.cameraY - frame.height * .42 + 92) * scaleY, frame.width * scaleX, (frame.height - 92) * scaleY)
  ctx.restore()
}
function drawActivity(ctx: CanvasRenderingContext2D, model: FlowModel, frame: SceneFrame): void {
  if (frame.width < 1000 || frame.height < 620) return
  const width = 326, x = frame.dock.x < frame.width / 2 ? frame.width - width - 24 : 24, y = frame.height - 157
  const position = point(model.node, model, frame), card = flowEditorRect(frame, position.x, position.y)
  if (card.x < x + width && card.x + card.width > x && card.y + card.height > y) return
  drawPanel(ctx, { x, y, width, height: 133 }, '#101215', '#2b3037', 8)
  label(ctx, 'ACTIVITY', x + 16, y + 24, COLORS.muted, mono(11))
  label(ctx, `${model.regions.filter(region => region.stage >= 0).length} running`, x + width - 16, y + 24, COLORS.running, mono(11), 'right')
  model.activity.forEach((activity, index) => {
    label(ctx, String(index + 1).padStart(2, '0'), x + 16, y + 53 + index * 26, COLORS.faint, mono(11))
    label(ctx, `${activity.region} / ${activity.step}`, x + 45, y + 53 + index * 26, index === 0 ? COLORS.text : COLORS.muted, mono(11))
  })
}
export const createFlowScene: SceneFactory = seed => {
  const model = createFlowModel(seed)
  let cachedKey = ''
  let lower: HTMLCanvasElement | undefined
  const releaseResources = (): void => {
    if (lower) lower.width = lower.height = 0
    lower = undefined
    cachedKey = ''
  }
  return {
    releaseResources,
    isForegroundMoving: model.isForegroundMoving,
    input: kind => model.input(kind),
    step: dt => model.step(dt),
    isMoving: model.isMoving,
    draw(ctx, frame) {
      const ratio = ctx.getTransform().a
      const key = JSON.stringify([frame.width, frame.height, frame.dock, ratio,
        model.cameraX, model.cameraY, model.node.id, model.editor.text,
        model.regions.map(r => [r.stage, r.failedNode, r.skippedNode])])
      const foreground = model.isForegroundMoving()
      const drawUpper = (target: CanvasRenderingContext2D): void => {
        label(target, 'Work graph', 28, 37, COLORS.strong, ui(18, 600))
        label(target, '7 regions  /  60 nodes  /  continuous work', 28, 61, COLORS.muted, mono(11))
        const position = point(model.node, model, frame)
        drawActivity(target, model, frame)
        drawFlowEditor(target, frame, model, position.x, position.y)
        drawMinimap(target, model, frame)
      }
      if (foreground || typeof document === 'undefined') {
        releaseResources()
        drawBackground(ctx, frame)
        drawFlowMap(ctx, model, frame)
        drawUpper(ctx)
        return
      }
      if (cachedKey !== key || !lower) {
        lower ??= document.createElement('canvas')
        lower.width = Math.round(frame.width * ratio)
        lower.height = Math.round(frame.height * ratio)
        const bottom = lower.getContext('2d')!
        bottom.scale(ratio, ratio)
        drawBackground(bottom, frame)
        drawFlowMap(bottom, model, frame, 'static')
        cachedKey = key
      }
      ctx.drawImage(lower, 0, 0, frame.width, frame.height)
      drawFlowMap(ctx, model, frame, 'dynamic')
      drawUpper(ctx)
    }
  }
}
