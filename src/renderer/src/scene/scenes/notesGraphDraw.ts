import { COLORS, clamp, lerp, ui, type Rect } from '../theme'
import type { SceneFrame } from '../types'
import { NOTE_CLUSTERS } from './notesData'
import type { GraphNode, NotesModel } from './notesModel'

export interface ViewportTransform {
  readonly ox: number
  readonly oy: number
  readonly scale: number
}

export interface GraphDrawCache {
  widths: Map<string, number>
  highlightSet: Set<number>
  blocked: Rect[]
  sx: number[]
  sy: number[]
  sr: number[]
}

export const toScreenX = (wx: number, vp: ViewportTransform): number => wx * vp.scale + vp.ox
export const toScreenY = (wy: number, vp: ViewportTransform): number => wy * vp.scale + vp.oy

function nodeRadius(n: GraphNode, scale: number): number {
  const base = clamp(3.1 + Math.sqrt(Math.max(1, n.degree)) * 1.45, 3.6, 8.6)
  return base * (0.72 + 0.28 * clamp(scale, 0.55, 1.85)) * (0.35 + 0.65 * n.birth)
}

function rectsOverlap(a: Rect, b: Rect, pad = 4): boolean {
  return !(
    a.x + a.width + pad <= b.x ||
    b.x + b.width + pad <= a.x ||
    a.y + a.height + pad <= b.y ||
    b.y + b.height + pad <= a.y
  )
}

function measureCached(ctx: CanvasRenderingContext2D, cache: GraphDrawCache, font: string, text: string): number {
  const key = `${font}|${text}`
  const hit = cache.widths.get(key)
  if (hit !== undefined) return hit
  ctx.font = font
  const w = Math.ceil(ctx.measureText(text).width)
  if (cache.widths.size > 600) cache.widths.clear()
  cache.widths.set(key, w)
  return w
}

/** Bağlantıları, düğümleri, nabızları ve düğümlerle çakışmayan etiketleri çizer. */
export function drawGraph(
  ctx: CanvasRenderingContext2D,
  frame: SceneFrame,
  model: NotesModel,
  vp: ViewportTransform,
  cardRect: Rect,
  legendRect: Rect | null,
  cache: GraphDrawCache
): void {
  const focusId = model.hoveredId
  const dim = model.dimFactor
  const nodes = model.nodes
  const edges = model.edges
  const nCount = nodes.length

  const sxArr = cache.sx
  const syArr = cache.sy
  const srArr = cache.sr
  sxArr.length = nCount
  syArr.length = nCount
  srArr.length = nCount

  const highlightSet = cache.highlightSet
  highlightSet.clear()
  if (focusId >= 0 && nodes[focusId]) {
    highlightSet.add(focusId)
    for (const nid of nodes[focusId].neighbors) highlightSet.add(nid)
  }

  for (let i = 0; i < nCount; i++) {
    const n = nodes[i]
    sxArr[i] = toScreenX(n.x, vp)
    syArr[i] = toScreenY(n.y, vp)
    const extra = i === focusId ? 1.5 : highlightSet.has(i) ? 0.8 : 0
    srArr[i] = nodeRadius(n, vp.scale) + extra
  }

  ctx.save()
  for (const n of model.retiringNodes) {
    ctx.globalAlpha = n.birth * 0.5
    ctx.strokeStyle = COLORS.faint
    ctx.lineWidth = 0.85
    ctx.beginPath()
    for (const peer of n.endpoints) {
      ctx.moveTo(toScreenX(n.x, vp), toScreenY(n.y, vp))
      ctx.lineTo(toScreenX(peer.x, vp), toScreenY(peer.y, vp))
    }
    ctx.stroke()
    ctx.fillStyle = COLORS.muted
    ctx.beginPath()
    ctx.arc(toScreenX(n.x, vp), toScreenY(n.y, vp), nodeRadius(n, vp.scale), 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  // 1) Odak dışı bağlantılar: tek stroke çağrısı.
  ctx.beginPath()
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i]
    if (e.progress < 1 || e.fresh > 0) continue
    if (focusId >= 0 && (e.a === focusId || e.b === focusId)) continue
    ctx.moveTo(sxArr[e.a], syArr[e.a])
    ctx.lineTo(sxArr[e.b], syArr[e.b])
  }
  ctx.strokeStyle = `rgba(132, 144, 162, ${lerp(0.38, 0.16, dim).toFixed(3)})`
  ctx.lineWidth = 0.85
  ctx.stroke()

  // 2) Odak düğümüne bağlı bağlantılar.
  if (focusId >= 0) {
    ctx.beginPath()
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i]
      if (e.progress < 1 || e.fresh > 0) continue
      if (e.a !== focusId && e.b !== focusId) continue
      ctx.moveTo(sxArr[e.a], syArr[e.a])
      ctx.lineTo(sxArr[e.b], syArr[e.b])
    }
    ctx.strokeStyle = 'rgba(122, 167, 255, 0.64)'
    ctx.lineWidth = 1.4
    ctx.stroke()
  }

  // 3) Yeni oluşan veya uzayan bağlantılar.
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i]
    if (e.progress >= 1 && e.fresh <= 0) continue
    const ax = sxArr[e.a]
    const ay = syArr[e.a]
    const bx = sxArr[e.b]
    const by = syArr[e.b]
    ctx.beginPath()
    ctx.moveTo(ax, ay)
    ctx.lineTo(lerp(ax, bx, e.progress), lerp(ay, by, e.progress))
    ctx.strokeStyle = `rgba(122, 167, 255, ${(0.56 + 0.42 * e.fresh).toFixed(3)})`
    ctx.lineWidth = 1.5 + 0.65 * e.fresh
    ctx.stroke()
  }

  // 4) Bağlantılar üzerinde akan sakin ışık darbeleri.
  for (let i = 0; i < model.pulses.length; i++) {
    const p = model.pulses[i]
    if (p.fromId >= nCount || p.toId >= nCount) continue
    const fx = sxArr[p.fromId]
    const fy = syArr[p.fromId]
    const tx = sxArr[p.toId]
    const ty = syArr[p.toId]
    if (p.progress < 1) {
      const px = lerp(fx, tx, p.progress)
      const py = lerp(fy, ty, p.progress)
      ctx.fillStyle = COLORS.running
      ctx.beginPath()
      ctx.arc(px, py, 3.4, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = 'rgba(122, 167, 255, 0.42)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.arc(px, py, 6.5, 0, Math.PI * 2)
      ctx.stroke()
    } else {
      ctx.strokeStyle = `rgba(122, 167, 255, ${((1 - p.arrival) * 0.55).toFixed(3)})`
      ctx.lineWidth = 1.25
      ctx.beginPath()
      ctx.arc(tx, ty, 8 + p.arrival * 16, 0, Math.PI * 2)
      ctx.stroke()
    }
  }

  // 5) Odak dışı düğümleri küme rengine göre toplu çiz.
  ctx.globalAlpha = lerp(0.88, 0.34, dim)
  for (let cIdx = 0; cIdx < NOTE_CLUSTERS.length; cIdx++) {
    const c = NOTE_CLUSTERS[cIdx]
    ctx.fillStyle = c.dot
    ctx.beginPath()
    for (let i = 0; i < nCount; i++) {
      const n = nodes[i]
      if (n.cluster !== cIdx || n.hub || highlightSet.has(n.id)) continue
      const sx = sxArr[i]
      const sy = syArr[i]
      if (sx < -16 || sx > frame.width + 16 || sy < -16 || sy > frame.height + 16) continue
      const r = srArr[i]
      ctx.moveTo(sx + r, sy)
      ctx.arc(sx, sy, r, 0, Math.PI * 2)
    }
    ctx.fill()

    ctx.fillStyle = c.hub
    ctx.beginPath()
    for (let i = 0; i < nCount; i++) {
      const n = nodes[i]
      if (n.cluster !== cIdx || !n.hub || highlightSet.has(n.id)) continue
      const sx = sxArr[i]
      const sy = syArr[i]
      if (sx < -16 || sx > frame.width + 16 || sy < -16 || sy > frame.height + 16) continue
      const r = srArr[i]
      ctx.moveTo(sx + r, sy)
      ctx.arc(sx, sy, r, 0, Math.PI * 2)
    }
    ctx.fill()
  }

  // Komşu düğümler.
  ctx.globalAlpha = 1
  for (const id of highlightSet) {
    if (id === focusId) continue
    const sx = sxArr[id]
    const sy = syArr[id]
    const r = srArr[id]
    ctx.fillStyle = NOTE_CLUSTERS[nodes[id].cluster].hub
    ctx.beginPath()
    ctx.arc(sx, sy, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(229, 226, 225, 0.42)'
    ctx.lineWidth = 1
    ctx.stroke()
  }

  // Odaktaki / açık düğüm.
  if (focusId >= 0 && nodes[focusId]) {
    const sx = sxArr[focusId]
    const sy = syArr[focusId]
    const r = srArr[focusId]
    ctx.strokeStyle = 'rgba(122, 167, 255, 0.5)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(sx, sy, r + 5.5, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = COLORS.running
    ctx.beginPath()
    ctx.arc(sx, sy, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = COLORS.strong
    ctx.lineWidth = 1.25
    ctx.stroke()
  }

  // 6) Çakışmasız düğüm etiketleri: hem etiketlerle hem diğer düğümlerle çakışmaz.
  const blocked = cache.blocked
  blocked.length = 0
  blocked.push(
    { x: frame.dock.x - 10, y: frame.dock.y - 10, width: frame.dock.width + 20, height: frame.dock.height + 20 },
    { x: 14, y: 10, width: 320, height: 64 }
  )
  if (model.cardProgress > 0.08) {
    blocked.push({ x: cardRect.x - 8, y: cardRect.y - 8, width: cardRect.width + 16, height: cardRect.height + 16 })
  }
  if (legendRect) {
    blocked.push({ x: legendRect.x - 6, y: legendRect.y - 6, width: legendRect.width + 12, height: legendRect.height + 12 })
  }

  const hitsAnyOtherNode = (ownerId: number, box: Rect): boolean => {
    const pad = 4
    for (let j = 0; j < nCount; j++) {
      if (j === ownerId) continue
      const nx = sxArr[j]
      const ny = syArr[j]
      const nr = srArr[j] + pad
      if (
        nx + nr > box.x &&
        nx - nr < box.x + box.width &&
        ny + nr > box.y &&
        ny - nr < box.y + box.height
      ) {
        return true
      }
    }
    return false
  }

  const drawNodeLabel = (n: GraphNode, font: string, textColor: string, alpha: number): void => {
    const sx = sxArr[n.id]
    const sy = syArr[n.id]
    if (sx < 22 || sx > frame.width - 22 || sy < 22 || sy > frame.height - 20) return
    const tw = measureCached(ctx, cache, font, n.title)
    const r = srArr[n.id]
    const boxW = tw + 10
    const boxH = 18

    // 4 aday konum (alt, üst, sağ, sol): temiz olanı seç, yoksa gizle.
    const candidates: readonly Rect[] = [
      { x: Math.round(sx - boxW * 0.5), y: Math.round(sy + r + 5), width: boxW, height: boxH },
      { x: Math.round(sx - boxW * 0.5), y: Math.round(sy - r - boxH - 5), width: boxW, height: boxH },
      { x: Math.round(sx + r + 7), y: Math.round(sy - boxH * 0.5), width: boxW, height: boxH },
      { x: Math.round(sx - r - boxW - 7), y: Math.round(sy - boxH * 0.5), width: boxW, height: boxH }
    ]

    let chosen: Rect | null = null
    for (let c = 0; c < candidates.length; c++) {
      const box = candidates[c]
      if (box.x < 8 || box.y < 8 || box.x + box.width > frame.width - 8 || box.y + box.height > frame.height - 8) {
        continue
      }
      let ok = true
      for (let i = 0; i < blocked.length; i++) {
        if (rectsOverlap(box, blocked[i], 4)) { ok = false; break }
      }
      if (!ok) continue
      if (hitsAnyOtherNode(n.id, box)) continue
      chosen = box
      break
    }
    if (!chosen) return

    blocked.push(chosen)
    ctx.globalAlpha = alpha
    ctx.fillStyle = 'rgba(12, 12, 12, 0.78)'
    ctx.fillRect(chosen.x, chosen.y, chosen.width, chosen.height)
    ctx.font = font
    ctx.fillStyle = textColor
    ctx.textAlign = 'center'
    ctx.fillText(n.title, chosen.x + chosen.width * 0.5, chosen.y + 13)
  }

  // Önem sırası: aktif düğüm → komşular (dereceye göre) → merkez düğümler.
  if (focusId >= 0 && nodes[focusId]) {
    drawNodeLabel(nodes[focusId], ui(12, 600), COLORS.strong, 1)
    const sortedNeighbors = nodes[focusId].neighbors.slice().sort((a, b) => nodes[b].degree - nodes[a].degree)
    for (let i = 0; i < sortedNeighbors.length; i++) {
      drawNodeLabel(nodes[sortedNeighbors[i]], ui(11.5, 500), COLORS.text, 0.94)
    }
  }

  const hubAlpha = lerp(0.82, 0.44, dim)
  for (let i = 0; i < nCount; i++) {
    const n = nodes[i]
    if (!n.hub || highlightSet.has(n.id)) continue
    drawNodeLabel(n, ui(11, 500), COLORS.muted, hubAlpha)
  }

  ctx.restore()
}
