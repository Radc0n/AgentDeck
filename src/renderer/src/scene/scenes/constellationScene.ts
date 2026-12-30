import { drawHeaderFade } from './sceneHeaderFade'
import {
  COLORS,
  clamp,
  drawBackground,
  label,
  lerp,
  mono,
  ui,
  type Rect
} from '../theme'
import type { SceneFactory, SceneFrame } from '../types'
import { createConstellationModel, type ConstellationGroup, type ConstellationModel } from './constellationModel'
import {
  drawCelestialGrid,
  drawFieldStars,
  drawStarPoint,
  getSkyProjection,
  projectSky,
  type SkyProjection
} from './constellationSky'

interface ProjectedGroup {
  readonly group: ConstellationGroup
  readonly pts: { x: number; y: number }[]
  readonly minX: number
  readonly maxX: number
  readonly minY: number
  readonly maxY: number
  readonly cx: number
  readonly cy: number
}

function rectsOverlap(a: Rect, b: Rect, pad = 4): boolean {
  return !(
    a.x + a.width + pad <= b.x ||
    b.x + b.width + pad <= a.x ||
    a.y + a.height + pad <= b.y ||
    b.y + b.height + pad <= a.y
  )
}

function projectGroup(frame: SceneFrame, g: ConstellationGroup, p: SkyProjection): ProjectedGroup | null {
  if (g.fadeAlpha <= 0.01 || g.stars.length === 0) return null
  const pts: { x: number; y: number }[] = new Array(g.stars.length)
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  let sumX = 0
  let sumY = 0
  let visible = false

  for (let i = 0; i < g.stars.length; i++) {
    const pt = projectSky(g.stars[i].x, g.stars[i].y, p)
    pts[i] = pt
    sumX += pt.x
    sumY += pt.y
    if (pt.x < minX) minX = pt.x
    if (pt.x > maxX) maxX = pt.x
    if (pt.y < minY) minY = pt.y
    if (pt.y > maxY) maxY = pt.y
    if (pt.x > -80 && pt.x < frame.width + 80 && pt.y > -80 && pt.y < frame.height + 80) visible = true
  }
  if (!visible) return null
  return { group: g, pts, minX, maxX, minY, maxY, cx: sumX / g.stars.length, cy: sumY / g.stars.length }
}

function drawConstellationFigure(
  ctx: CanvasRenderingContext2D,
  pg: ProjectedGroup,
  p: SkyProjection,
  isActive: boolean
): void {
  const g = pg.group
  const pts = pg.pts
  const alpha = g.fadeAlpha
  const scaleMod = 0.78 + 0.22 * p.scale

  // 1) İnce takımyıldız çizgileri (tek stroke).
  ctx.save()
  ctx.strokeStyle = isActive
    ? `rgba(122, 167, 255, ${(0.62 * alpha).toFixed(3)})`
    : `rgba(116, 150, 210, ${(0.38 * alpha).toFixed(3)})`
  ctx.lineWidth = isActive ? 1.15 : 0.95
  ctx.beginPath()
  for (let i = 0; i < g.edges.length; i++) {
    const e = g.edges[i]
    const a = pts[e.a]
    const b = pts[e.b]
    if (!a || !b) continue
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(lerp(a.x, b.x, e.progress), lerp(a.y, b.y, e.progress))
  }
  ctx.stroke()

  // 2) Kırınım çizgileri (tek stroke).
  ctx.strokeStyle = isActive
    ? `rgba(122, 167, 255, ${(0.4 * alpha).toFixed(3)})`
    : `rgba(229, 226, 225, ${(0.32 * alpha).toFixed(3)})`
  ctx.lineWidth = 0.85
  ctx.beginPath()
  for (let i = 0; i < g.stars.length; i++) {
    const s = g.stars[i]
    if (s.mag < 0.84 && s.glow <= 0.2) continue
    const pt = pts[i]
    const r = (1.6 + s.mag * 1.9 + s.glow * 1.1) * scaleMod
    const cross = r * (2.6 + s.glow * 2.2)
    ctx.moveTo(pt.x - cross, pt.y)
    ctx.lineTo(pt.x + cross, pt.y)
    ctx.moveTo(pt.x, pt.y - cross)
    ctx.lineTo(pt.x, pt.y + cross)
  }
  ctx.stroke()

  // 3) Yumuşak dış hale (tek fill).
  ctx.fillStyle = isActive
    ? `rgba(122, 167, 255, ${(0.18 * alpha).toFixed(3)})`
    : `rgba(229, 226, 225, ${(0.12 * alpha).toFixed(3)})`
  ctx.beginPath()
  for (let i = 0; i < g.stars.length; i++) {
    const s = g.stars[i]
    const pt = pts[i]
    const hr = (1.6 + s.mag * 1.9 + s.glow * 1.1) * scaleMod * 2.15
    ctx.moveTo(pt.x + hr, pt.y)
    ctx.arc(pt.x, pt.y, hr, 0, Math.PI * 2)
  }
  ctx.fill()

  // 4) Net yıldız çekirdekleri (tek fill).
  ctx.globalAlpha = alpha * 0.94
  ctx.fillStyle = isActive ? '#d9e7ff' : COLORS.strong
  ctx.beginPath()
  for (let i = 0; i < g.stars.length; i++) {
    const s = g.stars[i]
    const pt = pts[i]
    const r = (1.6 + s.mag * 1.9 + s.glow * 1.1) * scaleMod
    ctx.moveTo(pt.x + r, pt.y)
    ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2)
  }
  ctx.fill()

  // 5) Yalnızca yeni tamamlanan yıldızın sakin halkası.
  ctx.globalAlpha = 1
  for (let i = 0; i < g.stars.length; i++) {
    const s = g.stars[i]
    if (s.glow <= 0.02) continue
    const pt = pts[i]
    const r = (1.6 + s.mag * 1.9 + s.glow * 1.1) * scaleMod
    ctx.strokeStyle = `rgba(122, 167, 255, ${(s.glow * 0.45 * alpha).toFixed(3)})`
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(pt.x, pt.y, r + 4 + (1 - s.glow) * 14, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()
}

/** Tamamlanmış takımyıldız adını yıldızlardan ve diğer etiketlerden uzak yerleştirir. */
function drawConstellationLabel(
  ctx: CanvasRenderingContext2D,
  frame: SceneFrame,
  pg: ProjectedGroup,
  blocked: Rect[],
  labelWidths: Map<string, number>
): void {
  const g = pg.group
  if (!g.finished || !g.name || g.labelAlpha <= 0.02) return

  const text = `${g.code}  ${g.name}`
  let tw = labelWidths.get(text)
  if (tw === undefined) {
    ctx.font = mono(11)
    tw = Math.ceil(ctx.measureText(text).width)
    labelWidths.set(text, tw)
  }
  const boxW = tw + 12
  const boxH = 18

  const candidates: readonly Rect[] = [
    { x: Math.round(pg.cx - boxW * 0.5), y: Math.round(pg.maxY + 14), width: boxW, height: boxH },
    { x: Math.round(pg.cx - boxW * 0.5), y: Math.round(pg.minY - boxH - 12), width: boxW, height: boxH },
    { x: Math.round(pg.maxX + 14), y: Math.round(pg.cy - boxH * 0.5), width: boxW, height: boxH },
    { x: Math.round(pg.minX - boxW - 14), y: Math.round(pg.cy - boxH * 0.5), width: boxW, height: boxH },
    { x: Math.round(pg.maxX - boxW * 0.4), y: Math.round(pg.minY - boxH - 12), width: boxW, height: boxH },
    { x: Math.round(pg.minX - boxW * 0.6), y: Math.round(pg.minY - boxH - 12), width: boxW, height: boxH }
  ]

  let chosen: Rect | null = null
  for (let c = 0; c < candidates.length; c++) {
    const box = candidates[c]
    if (box.x < 12 || box.y < 12 || box.x + box.width > frame.width - 12 || box.y + box.height > frame.height - 12) {
      continue
    }
    let ok = true
    for (let i = 0; i < blocked.length; i++) {
      if (rectsOverlap(box, blocked[i], 4)) { ok = false; break }
    }
    if (ok) { chosen = box; break }
  }

  if (chosen) {
    blocked.push(chosen)
    ctx.save()
    ctx.font = mono(11)
    ctx.globalAlpha = g.labelAlpha * g.fadeAlpha * 0.84
    ctx.fillStyle = COLORS.muted
    ctx.textAlign = 'center'
    ctx.fillText(text, chosen.x + chosen.width * 0.5, chosen.y + 13)
    ctx.restore()
  }
}

/** Yazım sırasında beslenen (parlayan / sönen) yıldızı ve planlı bağ önizlemelerini çizer. */
function drawFormingStar(ctx: CanvasRenderingContext2D, model: ConstellationModel, p: SkyProjection): void {
  const f = model.forming
  const active = model.active
  const fp = projectSky(f.x, f.y, p)

  if (f.previewNeighbors.length > 0) {
    ctx.save()
    ctx.setLineDash([3, 5])
    ctx.lineWidth = 0.9
    ctx.strokeStyle = `rgba(122, 167, 255, ${(0.12 + f.charge * 0.34).toFixed(3)})`
    for (let i = 0; i < f.previewNeighbors.length; i++) {
      const target = active.stars[f.previewNeighbors[i]]
      if (!target) continue
      const np = projectSky(target.x, target.y, p)
      ctx.beginPath()
      ctx.moveTo(np.x, np.y)
      ctx.lineTo(fp.x, fp.y)
      ctx.stroke()
    }
    ctx.restore()
  }

  ctx.save()
  const orbitR = 11 - f.charge * 4.2
  ctx.setLineDash([2, 4])
  ctx.strokeStyle = `rgba(122, 167, 255, ${(0.18 + f.charge * 0.34 + f.pulse * 0.2).toFixed(3)})`
  ctx.lineWidth = 0.9
  ctx.beginPath()
  ctx.arc(fp.x, fp.y, orbitR, 0, Math.PI * 2)
  ctx.stroke()
  ctx.setLineDash([])

  if (f.pulse > 0.02) {
    ctx.strokeStyle = `rgba(122, 167, 255, ${(f.pulse * 0.42).toFixed(3)})`
    ctx.lineWidth = 0.95
    ctx.beginPath()
    ctx.arc(fp.x, fp.y, orbitR + (1 - f.pulse) * 15, 0, Math.PI * 2)
    ctx.stroke()
  }
  if (f.dimPulse > 0.02) {
    ctx.strokeStyle = `rgba(169, 171, 172, ${(f.dimPulse * 0.34).toFixed(3)})`
    ctx.lineWidth = 0.9
    ctx.beginPath()
    ctx.arc(fp.x, fp.y, 4 + f.dimPulse * 9, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()

  const coreR = (1.45 + f.charge * 2.65 + f.pulse * 0.65) * (0.8 + 0.2 * p.scale)
  const coreAlpha = clamp(0.3 + f.charge * 0.7, 0.24, 1)
  const cross = f.charge > 0.14 ? coreR * (2.3 + f.charge * 2.9) : 0
  drawStarPoint(ctx, fp.x, fp.y, coreR, coreAlpha, true, cross)
}

/** Terminalden uzak, tuş ipucu içermeyen sakin gözlemevi durum satırı. */
function drawQuietFooter(ctx: CanvasRenderingContext2D, frame: SceneFrame, model: ConstellationModel): void {
  if (frame.width < 880 || frame.height < 520) return
  const dockOnLeft = frame.dock.x + frame.dock.width * 0.5 < frame.width * 0.5
  const y = frame.height - 26
  const barW = 54
  const count = model.active.stars.length
  const mag = (2.4 - model.forming.charge * 1.8).toFixed(1)
  const info = `mag ${mag}  ·  ${count} / ${model.active.targetSize} stars`

  ctx.save()
  ctx.font = mono(11)
  const textW = Math.ceil(ctx.measureText(info).width)
  ctx.restore()

  if (dockOnLeft) {
    const rightX = frame.width - 28
    const barX = rightX - textW - barW - 14
    label(ctx, info, rightX, y, COLORS.faint, mono(11), 'right')
    if (barX > frame.dock.x + frame.dock.width + 24) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)'
      ctx.fillRect(barX, y - 5, barW, 2.5)
      ctx.fillStyle = COLORS.running
      ctx.fillRect(barX, y - 5, barW * model.forming.charge, 2.5)
    }
  } else {
    const leftX = 28
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)'
    ctx.fillRect(leftX, y - 5, barW, 2.5)
    ctx.fillStyle = COLORS.running
    ctx.fillRect(leftX, y - 5, barW * model.forming.charge, 2.5)
    label(ctx, info, leftX + barW + 14, y, COLORS.faint, mono(11))
  }
}

export const createConstellationScene: SceneFactory = (seed) => {
  const model = createConstellationModel(seed)
  const labelWidths = new Map<string, number>()

  return {
    input: (kind) => model.input(kind),
    step: (dtMs) => model.step(dtMs),
    isMoving: () => model.isMoving(),
    draw(ctx, frame) {
      drawBackground(ctx, frame, false)
      const proj = getSkyProjection(frame, model)

      drawCelestialGrid(ctx, frame, proj)
      drawFieldStars(ctx, frame, model)

      const dockOnLeft = frame.dock.x + frame.dock.width * 0.5 < frame.width * 0.5
      const blocked: Rect[] = [
        { x: frame.dock.x - 10, y: frame.dock.y - 10, width: frame.dock.width + 20, height: frame.dock.height + 20 },
        { x: 14, y: 10, width: 340, height: 64 },
        dockOnLeft
          ? { x: frame.width - 280, y: frame.height - 46, width: 266, height: 34 }
          : { x: 16, y: frame.height - 46, width: 266, height: 34 }
      ]

      // Tüm görünür takımyıldızları önce projekte et ve yıldız kutularını blok listesine ekle.
      const projected: ProjectedGroup[] = []
      for (let i = 0; i < model.groups.length; i++) {
        const pg = projectGroup(frame, model.groups[i], proj)
        if (!pg) continue
        projected.push(pg)
        for (let s = 0; s < pg.pts.length; s++) {
          const pt = pg.pts[s]
          blocked.push({ x: pt.x - 11, y: pt.y - 11, width: 22, height: 22 })
        }
      }
      const fp = projectSky(model.forming.x, model.forming.y, proj)
      blocked.push({ x: fp.x - 16, y: fp.y - 16, width: 32, height: 32 })

      for (let i = 0; i < projected.length; i++) {
        const pg = projected[i]
        if (pg.group !== model.active) drawConstellationFigure(ctx, pg, proj, false)
      }
      for (let i = 0; i < projected.length; i++) {
        const pg = projected[i]
        if (pg.group === model.active) drawConstellationFigure(ctx, pg, proj, true)
      }
      drawFormingStar(ctx, model, proj)

      for (let i = 0; i < projected.length; i++) {
        drawConstellationLabel(ctx, frame, projected[i], blocked, labelWidths)
      }

      const raHours = ((14 + Math.floor(model.cameraX / 120)) % 24 + 24) % 24
      const raMins = ((18 + Math.floor(Math.abs(model.cameraY) / 14)) % 60 + 60) % 60
      const raText = `RA ${String(raHours).padStart(2, '0')}h ${String(raMins).padStart(2, '0')}m`
      drawHeaderFade(ctx, { x: 14, y: 12, width: 350, height: 58 })
      label(ctx, 'Star chart', 26, 36, COLORS.strong, ui(17, 600))
      label(
        ctx,
        `${raText}  ·  ${model.completedCount} charted  ·  ${model.totalStars} stars`,
        26,
        57,
        COLORS.muted,
        mono(11)
      )

      drawQuietFooter(ctx, frame, model)
    }
  }
}
