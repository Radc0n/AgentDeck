import {
  COLORS, clamp, drawBackground, drawPanel, easeOutCubic, label, mono, ui, type Rect
} from '../theme'
import type { SceneFactory, SceneFrame } from '../types'
import { LAND_MASK, MAP_COLS, MAP_ROWS, projectLonLat, type MapRect } from './worldMap'
import { createWorldModel, type WorldModel } from './worldModel'
import { drawBottomStrip, drawSideReadout } from './worldPanels'

interface MapCache {
  ratio: number
  width: number
  height: number
  canvas: HTMLCanvasElement
}

function getArcControl(
  ax: number, ay: number, bx: number, by: number, laneOffset = 0
): { cx: number; cy: number } {
  const dist = Math.hypot(bx - ax, by - ay)
  const lift = Math.min(118, Math.max(24, dist * 0.22)) + laneOffset
  return { cx: (ax + bx) * 0.5, cy: (ay + by) * 0.5 - lift }
}

function quadPoint(
  ax: number, ay: number, cx: number, cy: number, bx: number, by: number, t: number
): { x: number; y: number } {
  const u = 1 - t
  return {
    x: u * u * ax + 2 * u * t * cx + t * t * bx,
    y: u * u * ay + 2 * u * t * cy + t * t * by
  }
}

function buildMapBitmap(mapFrame: Rect, map: MapRect, ratio: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  const el = document.createElement('canvas')
  el.width = Math.max(1, Math.round(mapFrame.width * ratio))
  el.height = Math.max(1, Math.round(mapFrame.height * ratio))
  const c = el.getContext('2d')
  if (!c) return null
  c.scale(ratio, ratio)
  const localFrame: Rect = { x: 0, y: 0, width: mapFrame.width, height: mapFrame.height }
  const localMap: MapRect = {
    x: map.x - mapFrame.x,
    y: map.y - mapFrame.y,
    width: map.width,
    height: map.height
  }
  drawPanel(c, localFrame, '#0e1013', '#1f242b', 10)
  drawGraticule(c, localFrame, localMap)
  paintLandDots(c, localMap)
  return el
}

function paintLandDots(ctx: CanvasRenderingContext2D, rect: MapRect): void {
  const stepX = rect.width / MAP_COLS
  const stepY = rect.height / MAP_ROWS
  const innerSize = Math.max(1.85, Math.min(2.55, stepX * 0.31))
  const coastSize = innerSize + 0.55

  // İç kara noktaları (kıtalar ilk bakışta seçilir, göz yormaz).
  ctx.fillStyle = '#333a45'
  for (let row = 0; row < MAP_ROWS; row++) {
    const py = rect.y + (row + 0.5) * stepY - innerSize * 0.5
    for (let col = 0; col < MAP_COLS; col++) {
      if (LAND_MASK[row * MAP_COLS + col] !== 1) continue
      ctx.fillRect(rect.x + (col + 0.5) * stepX - innerSize * 0.5, py, innerSize, innerSize)
    }
  }
  // Kıyı çizgisi noktaları hafif daha belirgin.
  ctx.fillStyle = '#525d6e'
  for (let row = 0; row < MAP_ROWS; row++) {
    const py = rect.y + (row + 0.5) * stepY - coastSize * 0.5
    for (let col = 0; col < MAP_COLS; col++) {
      if (LAND_MASK[row * MAP_COLS + col] !== 2) continue
      ctx.fillRect(rect.x + (col + 0.5) * stepX - coastSize * 0.5, py, coastSize, coastSize)
    }
  }
}

interface WorldLayout {
  readonly dockOnLeft: boolean
  readonly mapFrame: Rect
  readonly map: MapRect
  readonly side: Rect
  readonly bottomStrip: Rect | null
}

function computeLayout(frame: SceneFrame): WorldLayout {
  const dockOnLeft = frame.dock.x + frame.dock.width * 0.5 < frame.width * 0.5
  const pad = frame.width < 1000 ? 16 : 26
  const topY = 66
  const compact = frame.width < 1060 || frame.height < 640
  const sideW = frame.width < 960 ? 214 : frame.width < 1260 ? 248 : 284
  const sideH = frame.height - topY - pad
  const sideX = dockOnLeft ? frame.width - pad - sideW : pad
  const side: Rect = { x: sideX, y: topY, width: sideW, height: sideH }

  const frameX = dockOnLeft ? pad : sideX + sideW + 18
  const frameW = frame.width - pad * 2 - sideW - 18
  const frameH = Math.max(220, frame.dock.y - topY - 14)
  const mapFrame: Rect = { x: frameX, y: topY, width: frameW, height: frameH }

  const rulerLeft = 36
  const innerW = Math.max(200, frameW - rulerLeft - 16)
  const innerH = Math.max(160, frameH - 20)
  const targetRatio = 2.08
  let mapW = innerW
  let mapH = mapW / targetRatio
  if (mapH > innerH) {
    mapH = innerH
    mapW = Math.min(innerW, mapH * targetRatio)
  }
  const mapX = frameX + rulerLeft + (innerW - mapW) * 0.5
  const mapY = topY + 10 + (innerH - mapH) * 0.5

  let bottomStrip: Rect | null = null
  if (!compact) {
    const stripY = frame.dock.y + 4
    const stripH = frame.height - stripY - pad
    const stripX = dockOnLeft ? frame.dock.x + frame.dock.width + 18 : frameX
    const stripRight = dockOnLeft ? sideX - 18 : frame.dock.x - 18
    const stripW = stripRight - stripX
    if (stripW >= 340 && stripH >= 140) {
      bottomStrip = { x: stripX, y: stripY, width: stripW, height: stripH }
    }
  }

  return {
    dockOnLeft,
    mapFrame,
    map: { x: Math.round(mapX), y: Math.round(mapY), width: Math.round(mapW), height: Math.round(mapH) },
    side,
    bottomStrip
  }
}

function drawGraticule(ctx: CanvasRenderingContext2D, mapFrame: Rect, map: MapRect): void {
  ctx.save()
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.036)'
  ctx.lineWidth = 1
  for (const lat of [60, 30, 0, -30]) {
    const p = projectLonLat(0, lat, map)
    const y = Math.round(p.y) + 0.5
    ctx.beginPath()
    ctx.setLineDash(lat === 0 ? [4, 4] : [])
    ctx.moveTo(map.x, y)
    ctx.lineTo(map.x + map.width, y)
    ctx.stroke()
    const tag = lat === 0 ? '0°' : lat > 0 ? `${lat}°N` : `${Math.abs(lat)}°S`
    label(ctx, tag, mapFrame.x + 10, p.y + 4, '#4c535e', mono(11))
  }
  ctx.setLineDash([])
  for (const lon of [-120, -60, 0, 60, 120]) {
    const p = projectLonLat(lon, 0, map)
    const x = Math.round(p.x) + 0.5
    ctx.beginPath()
    ctx.moveTo(x, map.y)
    ctx.lineTo(x, map.y + map.height)
    ctx.stroke()
  }
  ctx.restore()
}

function drawRegionCode(
  ctx: CanvasRenderingContext2D, text: string, x: number, y: number,
  align: CanvasTextAlign, color: string
): void {
  const w = text.length * 6.7
  const padX = 3
  const left = align === 'right' ? x - w - padX : align === 'center' ? x - w * 0.5 - padX : x - padX
  ctx.fillStyle = 'rgba(14, 16, 19, 0.78)'
  ctx.fillRect(left, y - 10, w + padX * 2, 13)
  ctx.fillStyle = color
  ctx.textAlign = align
  ctx.fillText(text, x, y)
}

function drawWorldMapLayer(
  ctx: CanvasRenderingContext2D, m: WorldModel, mapFrame: Rect, map: MapRect, cache: MapCache | null
): void {
  if (cache) {
    ctx.drawImage(cache.canvas, mapFrame.x, mapFrame.y, mapFrame.width, mapFrame.height)
  } else {
    drawPanel(ctx, mapFrame, '#0e1013', '#1f242b', 10)
    drawGraticule(ctx, mapFrame, map)
    paintLandDots(ctx, map)
  }

  const points = m.regions.map((r) => projectLonLat(r.lon, r.lat, map))
  const activeFlags = new Uint8Array(m.regions.length)
  for (let i = 0; i < m.activeIds.length; i++) activeFlags[m.activeIds[i]] = 1

  ctx.save()
  for (const link of m.links) {
    const a = points[link.a]
    const b = points[link.b]
    const ctrl = getArcControl(a.x, a.y, b.x, b.y)
    ctx.strokeStyle = link.reveal < 1
      ? `rgba(122, 167, 255, ${(0.2 + (1 - link.reveal) * 0.28).toFixed(3)})`
      : 'rgba(130, 146, 168, 0.13)'
    ctx.lineWidth = 0.9
    ctx.beginPath()
    if (link.reveal >= 1) {
      ctx.moveTo(a.x, a.y)
      ctx.quadraticCurveTo(ctrl.cx, ctrl.cy, b.x, b.y)
    } else {
      const end = easeOutCubic(link.reveal)
      ctx.moveTo(a.x, a.y)
      for (let s = 1; s <= 16; s++) {
        const pt = quadPoint(a.x, a.y, ctrl.cx, ctrl.cy, b.x, b.y, (s / 16) * end)
        ctx.lineTo(pt.x, pt.y)
      }
    }
    ctx.stroke()
  }

  const visiblePackets = [...m.retiringPackets, ...m.packets]
  for (let idx = 0; idx < visiblePackets.length; idx++) {
    const pkt = visiblePackets[idx]
    ctx.save()
    ctx.globalAlpha *= pkt.fade * (0.35 + 0.65 * (idx + 1) / visiblePackets.length)
    const a = points[pkt.from]
    const b = points[pkt.to]
    const ctrl = getArcControl(a.x, a.y, b.x, b.y, ((pkt.id % 3) - 1) * 6)
    const t = clamp(pkt.progress, 0, 1)
    const recent = idx >= visiblePackets.length - 2

    // Çok ince rota rehberi; yoğun yazımda haritayı boğmaz.
    ctx.strokeStyle = pkt.recalled
      ? 'rgba(224, 179, 92, 0.14)'
      : recent ? 'rgba(122, 167, 255, 0.14)' : 'rgba(122, 167, 255, 0.08)'
    ctx.lineWidth = 0.85
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.quadraticCurveTo(ctrl.cx, ctrl.cy, b.x, b.y)
    ctx.stroke()

    // Kısa ve sakin paket kuyruğu.
    const tailLen = 0.11
    const t0 = pkt.recalled ? Math.min(1, t + tailLen) : Math.max(0, t - tailLen)
    ctx.strokeStyle = pkt.recalled ? 'rgba(224, 179, 92, 0.62)' : 'rgba(122, 167, 255, 0.72)'
    ctx.lineWidth = recent ? 1.35 : 0.8
    ctx.beginPath()
    for (let s = 0; s <= 10; s++) {
      const u = t0 + ((t - t0) * s) / 10
      const pt = quadPoint(a.x, a.y, ctrl.cx, ctrl.cy, b.x, b.y, u)
      if (s === 0) ctx.moveTo(pt.x, pt.y)
      else ctx.lineTo(pt.x, pt.y)
    }
    ctx.stroke()

    const head = quadPoint(a.x, a.y, ctrl.cx, ctrl.cy, b.x, b.y, t)
    ctx.fillStyle = pkt.recalled ? COLORS.verify : '#c2d8ff'
    ctx.beginPath()
    ctx.arc(head.x, head.y, 2.6, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  for (const ring of m.rings) {
    const p = points[ring.regionId]
    const alpha = (1 - ring.progress) * (ring.subtle ? 0.45 : 0.65)
    ctx.strokeStyle = `rgba(122, 167, 255, ${alpha.toFixed(3)})`
    ctx.lineWidth = ring.subtle ? 1 : 1.3
    ctx.beginPath()
    ctx.arc(p.x, p.y, 5 + easeOutCubic(ring.progress) * ring.maxRadius, 0, Math.PI * 2)
    ctx.stroke()
  }

  ctx.font = mono(11)
  for (const region of m.regions) {
    const p = points[region.id]
    if (!activeFlags[region.id]) {
      ctx.fillStyle = '#323842'
      ctx.beginPath()
      ctx.arc(p.x, p.y, 2, 0, Math.PI * 2)
      ctx.fill()
      continue
    }

    const heat = m.heat[region.id]
    const isSource = region.id === m.sourceId

    if (heat > 0.02) {
      ctx.strokeStyle = `rgba(122, 167, 255, ${(heat * 0.52).toFixed(3)})`
      ctx.lineWidth = 1.1
      ctx.beginPath()
      ctx.arc(p.x, p.y, 6 + heat * 6, 0, Math.PI * 2)
      ctx.stroke()
    }
    if (isSource) {
      ctx.strokeStyle = COLORS.running
      ctx.lineWidth = 1.3
      ctx.beginPath()
      ctx.arc(p.x, p.y, 7.5, 0, Math.PI * 2)
      ctx.stroke()
    }

    ctx.fillStyle = isSource ? '#dce8ff' : heat > 0.15 ? COLORS.running : '#9ba4b1'
    ctx.beginPath()
    ctx.arc(p.x, p.y, isSource ? 3.5 : 2.9, 0, Math.PI * 2)
    ctx.fill()

    const align: CanvasTextAlign =
      region.anchor === 'left' ? 'right' : region.anchor === 'right' ? 'left' : 'center'
    const lx = region.anchor === 'left' ? p.x - 11 : region.anchor === 'right' ? p.x + 11 : p.x
    const ly = region.anchor === 'top' ? p.y - 11 : region.anchor === 'bottom' ? p.y + 18 : p.y + 4
    const codeColor = isSource ? COLORS.strong : heat > 0.2 ? '#c5d8ff' : '#969da8'
    drawRegionCode(ctx, region.code, lx, ly, align, codeColor)
  }
  ctx.restore()
}

export const createWorldScene: SceneFactory = (seed) => {
  const model = createWorldModel(seed)
  let mapCache: MapCache | null = null

  return {
    releaseResources() {
      if (mapCache) mapCache.canvas.width = mapCache.canvas.height = 0
      mapCache = null
    },
    input: (kind) => model.input(kind),
    step: (dtMs) => model.step(dtMs),
    isMoving: () => model.isMoving(),
    draw(ctx, frame) {
      drawBackground(ctx, frame)
      const layout = computeLayout(frame)
      const pad = frame.width < 1000 ? 16 : 26

      label(ctx, 'Global traffic', pad, 34, COLORS.strong, ui(17, 600))
      label(
        ctx,
        `${model.activeIds.length} active regions  ·  ${model.links.length} mesh links  ·  edge routing`,
        pad,
        52,
        COLORS.faint,
        mono(11)
      )
      if (frame.width >= 960) {
        const p95 = model.p95LatencyMs > 0 ? `p95 ${model.p95LatencyMs} ms  ·  ` : ''
        label(
          ctx,
          `${p95}anycast mesh v2.4  ·  status nominal`,
          frame.width - pad,
          52,
          '#555d68',
          mono(11),
          'right'
        )
      }

      const ratio = typeof devicePixelRatio === 'number' ? Math.max(1, devicePixelRatio) : 1
      if (!mapCache || mapCache.ratio !== ratio || mapCache.width !== layout.mapFrame.width || mapCache.height !== layout.mapFrame.height) {
        const bitmap = buildMapBitmap(layout.mapFrame, layout.map, ratio)
        mapCache = bitmap ? { ratio, width: layout.mapFrame.width, height: layout.mapFrame.height, canvas: bitmap } : null
      }

      drawWorldMapLayer(ctx, model, layout.mapFrame, layout.map, mapCache)
      drawSideReadout(ctx, model, layout.side)
      if (layout.bottomStrip) drawBottomStrip(ctx, model, layout.bottomStrip)
    }
  }
}
