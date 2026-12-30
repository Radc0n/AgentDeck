import { clamp, seededRandom } from '../theme'
import { NOTE_CLUSTERS } from './notesData'

export const WORLD_W = 735
export const WORLD_H = 395

export interface GraphNode {
  readonly id: number
  readonly title: string
  readonly cluster: number
  readonly tags: readonly string[]
  readonly hub: boolean
  x: number
  y: number
  vx: number
  vy: number
  degree: number
  readonly neighbors: number[]
  /** Yeni doğan düğüm görünüm animasyonu (0..1). */
  birth: number
}

export interface GraphEdge {
  readonly a: number
  readonly b: number
  /** Çizim ilerlemesi (0..1); yeni bağlantılar yumuşakça uzar. */
  progress: number
  /** Yeni oluşan bağlantı vurgusu (1 → 0). */
  fresh: number
}

export interface LinkPulse {
  readonly fromId: number
  readonly toId: number
  progress: number
  readonly duration: number
  /** Hedefe ulaşınca genişleyen halka (0..1). */
  arrival: number
}

/** İlk çizim öncesi kuvvet yerleşimini hızlıca dengeler. */
export function settleInitialLayout(nodes: GraphNode[], edges: GraphEdge[], seed: number): void {
  const rng = seededRandom(seed ^ 0x9e3779b9)
  for (const n of nodes) {
    const c = NOTE_CLUSTERS[n.cluster]
    const angle = rng() * Math.PI * 2
    const radius = n.hub ? 18 + rng() * 55 : 50 + rng() * 145
    n.x = c.cx + Math.cos(angle) * radius
    n.y = c.cy + Math.sin(angle) * radius
    n.vx = 0
    n.vy = 0
  }

  const cell = 115
  const grid = new Map<number, number[]>()
  const keyOf = (gx: number, gy: number): number => ((gx + 200) << 12) | (gy + 200)

  for (let iter = 0; iter < 130; iter++) {
    const alpha = 1 - iter / 130
    const stepScale = 0.35 + alpha * 0.65
    grid.clear()

    for (let i = 0; i < nodes.length; i++) {
      const gx = Math.floor(nodes[i].x / cell)
      const gy = Math.floor(nodes[i].y / cell)
      const k = keyOf(gx, gy)
      const bucket = grid.get(k)
      if (bucket) bucket.push(i)
      else grid.set(k, [i])
    }

    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i]
      const gx = Math.floor(a.x / cell)
      const gy = Math.floor(a.y / cell)
      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const bucket = grid.get(keyOf(gx + ox, gy + oy))
          if (!bucket) continue
          for (let k = 0; k < bucket.length; k++) {
            const j = bucket[k]
            if (j <= i) continue
            const b = nodes[j]
            let dx = b.x - a.x
            let dy = b.y - a.y
            let d2 = dx * dx + dy * dy
            if (d2 < 1) { dx = 0.7; dy = 0.7; d2 = 1 }
            if (d2 > 145 * 145) continue
            const dist = Math.sqrt(d2)
            const minSep = (a.hub || b.hub) ? 54 : 38
            const push = (d2 < minSep * minSep ? 1100 : 420) / d2
            const fx = (dx / dist) * push * stepScale
            const fy = (dy / dist) * push * stepScale
            a.vx -= fx
            a.vy -= fy
            b.vx += fx
            b.vy += fy
          }
        }
      }
    }

    for (let i = 0; i < edges.length; i++) {
      const e = edges[i]
      const a = nodes[e.a]
      const b = nodes[e.b]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const dist = Math.sqrt(dx * dx + dy * dy) || 1
      const same = a.cluster === b.cluster
      const rest = same ? 66 : 165
      const k = same ? 0.042 : 0.014
      const force = (dist - rest) * k * stepScale
      const fx = (dx / dist) * force
      const fy = (dy / dist) * force
      a.vx += fx
      a.vy += fy
      b.vx -= fx
      b.vy -= fy
    }

    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i]
      const c = NOTE_CLUSTERS[n.cluster]
      const pull = n.hub ? 0.022 : 0.011
      n.vx += (c.cx - n.x) * pull * stepScale
      n.vy += (c.cy - n.y) * pull * stepScale
      n.vx *= 0.78
      n.vy *= 0.78
      n.x += clamp(n.vx, -18, 18)
      n.y += clamp(n.vy, -18, 18)
      if (n.x < -WORLD_W) n.x = -WORLD_W + (-WORLD_W - n.x) * 0.2
      if (n.x > WORLD_W) n.x = WORLD_W - (n.x - WORLD_W) * 0.2
      if (n.y < -WORLD_H) n.y = -WORLD_H + (-WORLD_H - n.y) * 0.2
      if (n.y > WORLD_H) n.y = WORLD_H - (n.y - WORLD_H) * 0.2
    }
  }

  for (const n of nodes) {
    n.vx = 0
    n.vy = 0
  }
}

/** Yalnızca etkilenen düğüm çevresinde küçük yerel gevşeme uygular. */
export function stepLocalRelax(
  nodes: GraphNode[],
  relaxSet: Set<number>,
  relaxEnergy: number,
  dtSec: number
): number {
  if (relaxEnergy <= 0.001) {
    relaxSet.clear()
    return 0
  }
  const ids = Array.from(relaxSet)
  const strength = relaxEnergy * Math.min(dtSec * 60, 2.2)

  for (let i = 0; i < ids.length; i++) {
    const a = nodes[ids[i]]
    let fx = 0
    let fy = 0

    for (let j = 0; j < nodes.length; j++) {
      if (j === a.id) continue
      const b = nodes[j]
      const dx = a.x - b.x
      const dy = a.y - b.y
      const d2 = dx * dx + dy * dy
      if (d2 < 1 || d2 > 115 * 115) continue
      const dist = Math.sqrt(d2)
      const push = (d2 < 46 * 46 ? 260 : 85) / d2
      fx += (dx / dist) * push
      fy += (dy / dist) * push
    }

    for (let k = 0; k < a.neighbors.length; k++) {
      const b = nodes[a.neighbors[k]]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const dist = Math.sqrt(dx * dx + dy * dy) || 1
      const rest = a.cluster === b.cluster ? 70 : 158
      const pull = (dist - rest) * 0.018
      fx += (dx / dist) * pull
      fy += (dy / dist) * pull
    }

    a.vx = (a.vx + fx * strength * 0.25) * 0.78
    a.vy = (a.vy + fy * strength * 0.25) * 0.78
    a.x = clamp(a.x + clamp(a.vx, -5, 5), -WORLD_W, WORLD_W)
    a.y = clamp(a.y + clamp(a.vy, -5, 5), -WORLD_H, WORLD_H)
  }

  const nextEnergy = Math.max(0, relaxEnergy - dtSec * 0.48)
  if (nextEnergy <= 0.001) {
    for (const id of ids) {
      nodes[id].vx = 0
      nodes[id].vy = 0
    }
    relaxSet.clear()
    return 0
  }
  return nextEnergy
}

/** Ebeveyn düğüm çevresinde en boş konumu seçer. */
export function findFreeNeighborPos(
  nodes: readonly GraphNode[],
  parent: GraphNode,
  rng: () => number
): { x: number; y: number } {
  let bestX = parent.x + 84
  let bestY = parent.y - 36
  let bestScore = -1
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2 + rng() * 0.25
    const dist = 76 + rng() * 32
    const cx = clamp(parent.x + Math.cos(angle) * dist, -WORLD_W + 60, WORLD_W - 60)
    const cy = clamp(parent.y + Math.sin(angle) * dist, -WORLD_H + 60, WORLD_H - 60)
    let minDist = Infinity
    for (const n of nodes) {
      const d = Math.hypot(n.x - cx, n.y - cy)
      if (d < minDist) minDist = d
    }
    if (minDist > bestScore) {
      bestScore = minDist
      bestX = cx
      bestY = cy
    }
  }
  return { x: bestX, y: bestY }
}
