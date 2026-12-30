import type { Rect } from '../theme'

/** Başlık arkasındaki çizimi yumuşakça söndür. */
export function drawHeaderFade(ctx: CanvasRenderingContext2D, box: Rect): void {
  ctx.save()
  ctx.translate(box.x + box.width * 0.5, box.y + box.height * 0.5)
  ctx.scale(box.width * 0.7, box.height * 0.9)
  const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  fade.addColorStop(0, '#0c0c0c')
  fade.addColorStop(0.65, '#0c0c0c')
  fade.addColorStop(1, 'rgba(12, 12, 12, 0)')
  ctx.fillStyle = fade
  ctx.fillRect(-1, -1, 2, 2)
  ctx.restore()
}
