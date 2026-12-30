import { COLORS, clamp } from '../theme'
import type { SceneFrame } from '../types'
import type { ConstellationModel } from './constellationModel'

export interface SkyProjection {
  readonly cx: number
  readonly cy: number
  readonly cos: number
  readonly sin: number
  readonly scale: number
  readonly camX: number
  readonly camY: number
}

export function getSkyProjection(frame: SceneFrame, model: ConstellationModel): SkyProjection {
  const dockOnLeft = frame.dock.x + frame.dock.width * 0.5 < frame.width * 0.5
  const scale = clamp(Math.min(frame.width / 1380, frame.height / 790), 0.62, 1.08)
  const cx = dockOnLeft ? frame.width * 0.56 : frame.width * 0.44
  const cy = frame.height * 0.44
  return {
    cx,
    cy,
    cos: Math.cos(model.rotation),
    sin: Math.sin(model.rotation),
    scale,
    camX: model.cameraX,
    camY: model.cameraY
  }
}

export function projectSky(wx: number, wy: number, p: SkyProjection): { x: number; y: number } {
  const dx = (wx - p.camX) * p.scale
  const dy = (wy - p.camY) * p.scale
  return {
    x: p.cx + dx * p.cos - dy * p.sin,
    y: p.cy + dx * p.sin + dy * p.cos
  }
}

/** Çok hafif gök haritası yayları ve derece çentikleri. */
export function drawCelestialGrid(ctx: CanvasRenderingContext2D, frame: SceneFrame, p: SkyProjection): void {
  ctx.save()
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.032)'
  ctx.lineWidth = 1

  const radii = [190, 360, 540, 740]
  for (let i = 0; i < radii.length; i++) {
    ctx.beginPath()
    ctx.arc(p.cx, p.cy, radii[i] * p.scale, 0, Math.PI * 2)
    ctx.stroke()
  }

  const rot = Math.atan2(p.sin, p.cos)
  const maxR = Math.hypot(frame.width, frame.height)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI + rot
    const dx = Math.cos(a) * maxR
    const dy = Math.sin(a) * maxR
    ctx.beginPath()
    ctx.moveTo(p.cx - dx, p.cy - dy)
    ctx.lineTo(p.cx + dx, p.cy + dy)
    ctx.stroke()
  }

  const tickR = 360 * p.scale
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)'
  ctx.beginPath()
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2 + rot
    const len = i % 3 === 0 ? 7 : 3.5
    const cos = Math.cos(a)
    const sin = Math.sin(a)
    ctx.moveTo(p.cx + cos * (tickR - len), p.cy + sin * (tickR - len))
    ctx.lineTo(p.cx + cos * tickR, p.cy + sin * tickR)
  }
  ctx.stroke()
  ctx.restore()
}

/** 3 katmanlı paralaks arka plan yıldız alanı (katman başına toplu çizim). */
export function drawFieldStars(
  ctx: CanvasRenderingContext2D,
  frame: SceneFrame,
  model: ConstellationModel
): void {
  const spanX = frame.width + 260
  const spanY = frame.height + 260
  const parallax = [0.22, 0.48, 0.78] as const
  const rotScale = [0.35, 0.65, 0.9] as const
  const layerAlpha = [0.23, 0.34, 0.5] as const

  ctx.save()
  for (let layer = 0; layer < 3; layer++) {
    const pf = parallax[layer]
    const ang = model.rotation * rotScale[layer]
    const cos = Math.cos(ang)
    const sin = Math.sin(ang)

    ctx.globalAlpha = layerAlpha[layer]
    ctx.fillStyle = layer === 2 ? '#c6d6f2' : '#d9dce3'
    ctx.beginPath()

    for (let i = 0; i < model.fieldStars.length; i++) {
      const s = model.fieldStars[i]
      if (s.layer !== layer) continue

      const wx = s.x - model.cameraX * pf
      const wy = s.y - model.cameraY * pf
      const rx = wx * cos - wy * sin
      const ry = wx * sin + wy * cos
      const sx = (((rx + spanX * 0.5) % spanX) + spanX) % spanX - 130
      const sy = (((ry + spanY * 0.5) % spanY) + spanY) % spanY - 130
      if (sx < -4 || sx > frame.width + 4 || sy < -4 || sy > frame.height + 4) continue

      if (layer === 0) {
        const d = s.radius * 1.9
        ctx.rect(sx - s.radius, sy - s.radius, d, d)
      } else {
        ctx.moveTo(sx + s.radius, sy)
        ctx.arc(sx, sy, s.radius, 0, Math.PI * 2)
      }
    }
    ctx.fill()
  }
  ctx.restore()
}

/** İnce 4-uçlu yıldız kırınım çizgileri ve net yıldız çekirdeği. */
export function drawStarPoint(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  alpha: number,
  accent: boolean,
  crosshair: number
): void {
  ctx.save()
  ctx.globalAlpha = alpha

  if (crosshair > 0.1) {
    ctx.strokeStyle = accent ? 'rgba(122, 167, 255, 0.42)' : 'rgba(229, 226, 225, 0.34)'
    ctx.lineWidth = 0.85
    ctx.beginPath()
    ctx.moveTo(x - crosshair, y)
    ctx.lineTo(x + crosshair, y)
    ctx.moveTo(x, y - crosshair)
    ctx.lineTo(x, y + crosshair)
    ctx.stroke()
  }

  ctx.fillStyle = accent ? 'rgba(122, 167, 255, 0.18)' : 'rgba(229, 226, 225, 0.12)'
  ctx.beginPath()
  ctx.arc(x, y, radius * 2.15, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = accent ? '#d9e7ff' : COLORS.strong
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}
