import { COLORS, TOKEN_COLORS, clamp, drawCaret, drawPanel, easeInOutCubic, label, mono, ui } from '../theme'
import { tokenize } from '../highlight'
import type { SceneFrame } from '../types'
import type { FlowModel } from './flowModel'

type FlowCard = Pick<FlowModel, 'node' | 'edit' | 'editor'>

export function flowEditorRect(frame: SceneFrame, nodeX: number, nodeY: number) {
  let width = Math.min(418, frame.width - 40)
  const height = 338
  const sideWidth = frame.width - frame.dock.width - 40
  if (frame.dock.y < height + 120 && sideWidth >= 280) width = Math.min(width, sideWidth)
  let x = clamp(nodeX - 12, 20, frame.width - width - 20)
  let y = clamp(nodeY - 12, 102, frame.height - height - 20)
  const dock = frame.dock
  if (x < dock.x + dock.width + 12 && x + width > dock.x - 12 && y + height > dock.y - 12) {
    y = Math.max(102, dock.y - height - 18)
    if (y + height > dock.y && frame.width >= width + dock.width + 40) x = dock.x + dock.width / 2 < frame.width / 2 ? frame.width - width - 20 : 20
  }
  return { x, y, width, height }
}
/** Kart yerinde solar, yenisi kendi düğümünde belirir; ekranda gezen bir öğe yoktur. */
export function drawFlowEditor(ctx: CanvasRenderingContext2D, frame: SceneFrame, model: FlowModel, nodeX: number, nodeY: number): void {
  const progress = model.phase === 'travel' ? clamp(model.phaseTime / 600) : 1
  const { previousCard } = model
  if (progress < .45) {
    const oldX = previousCard.node.x - model.cameraX + frame.width / 2
    const oldY = previousCard.node.y - model.cameraY + frame.height * .42
    drawFlowCard(ctx, frame, model, previousCard, oldX, oldY, 1 - easeInOutCubic(progress / .45))
  }
  if (progress > .4) drawFlowCard(ctx, frame, model, model, nodeX, nodeY, easeInOutCubic((progress - .4) / .6))
}

function drawFlowCard(ctx: CanvasRenderingContext2D, frame: SceneFrame, model: FlowModel, card: FlowCard, nodeX: number, nodeY: number, opacity: number): void {
  const { x, y, width, height } = flowEditorRect(frame, nodeX, nodeY)
  ctx.save()
  ctx.globalAlpha = opacity
  drawPanel(ctx, { x, y, width, height }, '#17191d', '#44536b', 10)
  label(ctx, 'NODE SETTINGS', x + 18, y + 25, COLORS.running, mono(11))
  label(ctx, card.node.title, x + 18, y + 51, COLORS.strong, ui(16, 600))
  label(ctx, `${model.regions[card.node.region].name.toLowerCase()} / ${card.node.kind}`, x + width - 18, y + 25, COLORS.faint, mono(11), 'right')
  ctx.strokeStyle = COLORS.border
  ctx.beginPath()
  ctx.moveTo(x, y + 66)
  ctx.lineTo(x + width, y + 66)
  ctx.stroke()
  card.edit.fields.forEach((field, index) => {
    const fieldX = x + 18 + index * (width - 36) / card.edit.fields.length
    const value = field.pattern ? new RegExp(field.pattern).exec(card.editor.text)?.[1] ?? field.value : field.value
    label(ctx, field.label, fieldX, y + 88, COLORS.faint, mono(11))
    label(ctx, value, fieldX, y + 108, COLORS.text, ui(12))
  })
  drawPanel(ctx, { x: x + 12, y: y + 123, width: width - 24, height: 172 }, '#101215', COLORS.border, 5)
  label(ctx, card.edit.file, x + 24, y + 143, COLORS.muted, mono(11))
  const lines = card.editor.text.split('\n')
  const before = card.editor.text.slice(0, card.editor.caret).split('\n')
  ctx.save()
  ctx.beginPath()
  ctx.rect(x + 45, y + 151, width - 65, 142)
  ctx.clip()
  ctx.font = mono(11)
  const characterWidth = ctx.measureText('M').width
  for (let index = 0; index < lines.length; index++) {
    const lineY = y + 164 + index * 16
    ctx.font = mono(11)
    const shift = index === before.length - 1 ? Math.max(0, before[before.length - 1].length * characterWidth - (width - 90)) : 0
    let textX = x + 48 - shift
    for (const token of tokenize(lines[index])) {
      label(ctx, token.text, textX, lineY, TOKEN_COLORS[token.kind], mono(11))
      ctx.font = mono(11)
      textX += token.text.length * characterWidth
    }
  }
  ctx.font = mono(11)
  const caretX = x + 48 + Math.min(before[before.length - 1].length * characterWidth, width - 90)
  drawCaret(ctx, caretX, y + 154 + (before.length - 1) * 16, 13, frame.now, model.reaction > 0)
  ctx.restore()
  for (let index = 0; index < lines.length; index++) label(ctx, String(index + 1), x + 25, y + 164 + index * 16, COLORS.faint, mono(11))
  const enabled = /enabled[\"\s]*[:=]\s*(true|false)/.exec(card.editor.text)?.[1] !== 'false' && card.edit.enabled
  drawPanel(ctx, { x: x + 18, y: y + 304, width: 24, height: 13 }, enabled ? '#2e463a' : '#303236', '#496a54', 7)
  ctx.fillStyle = COLORS.done
  ctx.beginPath()
  ctx.arc(x + (enabled ? 35 : 25), y + 310.5, 4, 0, Math.PI * 2)
  ctx.fill()
  label(ctx, enabled ? 'Enabled' : 'Disabled', x + 49, y + 315, COLORS.muted, ui(11))
  label(ctx, model.pending > 0 ? `${model.pending} queued` : model.reaction > 0 ? 'Edited' : width > 360 ? 'Local config' : '', x + (width > 360 ? 135 : 108), y + 315, model.reaction > 0 ? COLORS.running : COLORS.faint, mono(11))
  drawPanel(ctx, { x: x + width - 88, y: y + 297, width: 70, height: 28 }, model.phase === 'save' ? '#334a70' : '#26364f', '#48658f', 5)
  label(ctx, 'Save ↵', x + width - 53, y + 315, COLORS.text, ui(12), 'center')
  if (model.reaction > 0) {
    ctx.strokeStyle = COLORS.running
    ctx.globalAlpha = opacity * model.reaction * .5
    ctx.beginPath()
    ctx.arc(x + width - 21, y + 24, 5 + (1 - model.reaction) * 9, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()
}
