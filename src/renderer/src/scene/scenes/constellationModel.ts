import { clamp, easeInOutCubic, lerp, seededRandom } from '../theme'
import type { SceneInput } from '../types'
import {
  buildFieldStars,
  GREEK_CODES,
  shuffleNames,
  shuffleShapes,
  STARTER_CONSTELLATIONS,
  type FieldStar,
  type ShapeBlueprint
} from './constellationData'

export interface ConstellationStar {
  readonly x: number
  readonly y: number
  readonly mag: number
  /** Tamamlanma parlaması (1 → 0). */
  glow: number
}

export interface ConstellationEdge {
  readonly a: number
  readonly b: number
  /** Çizginin uzama ilerlemesi (0..1). */
  progress: number
}

interface PlannedShape {
  readonly stars: readonly { x: number; y: number; mag: number }[]
  readonly edges: readonly [number, number][]
}

export interface ConstellationGroup {
  readonly id: number
  name: string
  code: string
  readonly cx: number
  readonly cy: number
  readonly targetSize: number
  readonly stars: ConstellationStar[]
  readonly edges: ConstellationEdge[]
  finished: boolean
  labelAlpha: number
  fading: boolean
  fadeAlpha: number
}

export interface FormingStar {
  x: number
  y: number
  /** 0..1 arası doluluk; her harf artırır, backspace azaltır. */
  charge: number
  /** Kısa parlama tepkisi (1 → 0). */
  pulse: number
  /** Backspace sönüm tepkisi (1 → 0). */
  dimPulse: number
  /** Aynı yıldız için girilen ardışık harf sayısı. */
  chars: number
  /** Oluşmakta olan yıldızın bağlanacağı önizleme komşu indeksleri. */
  previewNeighbors: number[]
}

export interface ConstellationModel {
  readonly fieldStars: readonly FieldStar[]
  readonly groups: readonly ConstellationGroup[]
  readonly active: ConstellationGroup
  readonly forming: FormingStar
  readonly cameraX: number
  readonly cameraY: number
  readonly rotation: number
  readonly driftEnergy: number
  readonly completedCount: number
  readonly totalStars: number
  input(kind: SceneInput): void
  step(dtMs: number): void
  isMoving(): boolean
}

const MAX_FINISHED = 8
const MIN_GROUP_SEP = 315
const SKY_DOME_R = 640
const CHARGE_STEP = 0.15
const AUTO_COMPLETE_CHARS = 10

export function createConstellationModel(seed: number): ConstellationModel {
  const rng = seededRandom(seed ^ 0x4a2f8b1)
  const fieldStars = buildFieldStars(seed)
  const namePool = shuffleNames(seed)
  const shapePool = shuffleShapes(seed)
  let nameCursor = 0
  let shapeCursor = 0
  let nextGroupId = 1

  const groups: ConstellationGroup[] = []

  // Başlangıçta gökyüzünü dolduran 7 geniş aralıklı takımyıldız.
  for (const tpl of STARTER_CONSTELLATIONS) {
    groups.push({
      id: nextGroupId++,
      name: tpl.name,
      code: tpl.code,
      cx: tpl.cx,
      cy: tpl.cy,
      targetSize: tpl.stars.length,
      stars: tpl.stars.map((s) => ({ x: tpl.cx + s.dx, y: tpl.cy + s.dy, mag: s.mag, glow: 0 })),
      edges: tpl.edges.map(([a, b]) => ({ a, b, progress: 1 })),
      finished: true,
      labelAlpha: 1,
      fading: false,
      fadeAlpha: 1
    })
  }

  /** Şablonu rastgele döndürüp hafifçe ölçekleyerek benzersiz bir takımyıldız planı üretir. */
  const instantiateShape = (cx: number, cy: number): PlannedShape => {
    const tpl: ShapeBlueprint = shapePool[shapeCursor % shapePool.length]
    shapeCursor += 1
    const angle = rng() * Math.PI * 2
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const flipX = rng() < 0.5 ? 1 : -1
    const scale = 0.88 + rng() * 0.2

    const stars = tpl.stars.map((s) => {
      const lx = s.dx * flipX * scale
      const ly = s.dy * scale
      const rx = lx * cos - ly * sin + (rng() - 0.5) * 8
      const ry = lx * sin + ly * cos + (rng() - 0.5) * 8
      return { x: cx + rx, y: cy + ry, mag: s.mag }
    })
    return { stars, edges: tpl.edges }
  }

  let activePlan = instantiateShape(10, -10)

  const edgesForNextIndex = (plan: PlannedShape, nextIdx: number): number[] => {
    const out: number[] = []
    for (const [a, b] of plan.edges) {
      if (b === nextIdx && a < nextIdx) out.push(a)
      else if (a === nextIdx && b < nextIdx) out.push(b)
    }
    if (out.length === 0 && nextIdx > 0) out.push(nextIdx - 1)
    return out
  }

  const createActiveGroup = (cx: number, cy: number, plan: PlannedShape, initialStars: number): ConstellationGroup => {
    const stars: ConstellationStar[] = []
    const edges: ConstellationEdge[] = []
    for (let i = 0; i < initialStars && i < plan.stars.length; i++) {
      const ps = plan.stars[i]
      stars.push({ x: ps.x, y: ps.y, mag: ps.mag, glow: initialStars === 1 ? 0.65 : 0 })
      for (const prev of edgesForNextIndex(plan, i)) {
        edges.push({ a: prev, b: i, progress: 1 })
      }
    }
    const g: ConstellationGroup = {
      id: nextGroupId++,
      name: '',
      code: '',
      cx,
      cy,
      targetSize: plan.stars.length,
      stars,
      edges,
      finished: false,
      labelAlpha: 0,
      fading: false,
      fadeAlpha: 1
    }
    groups.push(g)
    return g
  }

  let active = createActiveGroup(10, -10, activePlan, 2)
  const forming: FormingStar = {
    x: activePlan.stars[2].x,
    y: activePlan.stars[2].y,
    charge: 0.2,
    pulse: 0,
    dimPulse: 0,
    chars: 0,
    previewNeighbors: edgesForNextIndex(activePlan, 2)
  }

  let cameraX = active.cx
  let cameraY = active.cy
  let camFromX = cameraX
  let camFromY = cameraY
  let camToX = cameraX
  let camToY = cameraY
  let camElapsed = 0
  let camDuration = 0

  let rotation = 0
  let driftEnergy = 0

  const nextCatalogName = (): { name: string; code: string } => {
    const base = namePool[nameCursor % namePool.length]
    const cycle = Math.floor(nameCursor / namePool.length)
    const code = GREEK_CODES[(STARTER_CONSTELLATIONS.length + nameCursor) % GREEK_CODES.length]
    nameCursor += 1
    const sectors = ['NORTH', 'SOUTH', 'EAST', 'WEST', 'INNER', 'OUTER', 'UPPER', 'LOWER']
    return { name: cycle === 0 ? base : `${base} ${sectors[(cycle - 1) % sectors.length]}`, code }
  }

  /** Gökyüzü kubbesi içinde çakışmasız ve iki yarıyı dengeli dolduran boş bölge seçer. */
  const pickEmptySkyRegion = (): { x: number; y: number } => {
    const obstacles = groups.filter((g) => !g.fading || g.fadeAlpha > 0.12)
    let bestX = 0
    let bestY = 0
    let bestScore = -Infinity

    // Kubbe içi aday ızgarası: sol/sağ yarı her zaman komşularla dengeli kalır.
    const radii = [120, 250, 380, 500, 610]
    for (let rIdx = 0; rIdx < radii.length; rIdx++) {
      const r = radii[rIdx]
      const steps = Math.max(12, Math.round(r / 18))
      for (let i = 0; i < steps; i++) {
        const angle = (i / steps) * Math.PI * 2 + rng() * 0.2
        const cx = Math.cos(angle) * r
        const cy = Math.sin(angle) * r * 0.72
        if (Math.hypot(cx, cy) > SKY_DOME_R) continue

        let minDist = Infinity
        let leftCount = 0
        let rightCount = 0
        let visibleCount = 0

        for (let j = 0; j < obstacles.length; j++) {
          const ox = obstacles[j].cx - cx
          const oy = obstacles[j].cy - cy
          const d = Math.hypot(ox, oy)
          if (d < minDist) minDist = d
          if (!obstacles[j].fading && d < 760) {
            visibleCount += 1
            if (ox < -120) leftCount += 1
            if (ox > 120) rightCount += 1
          }
        }
        if (minDist < MIN_GROUP_SEP) continue

        const camDist = Math.hypot(cx - cameraX, cy - cameraY)
        // Kameradan tatlı bir kayma mesafesi (240..540 px) ve iki yanda komşu dengesi.
        const balance = Math.min(leftCount, 2) * 95 + Math.min(rightCount, 2) * 95
        const moveScore = camDist >= 220 && camDist <= 560 ? 80 : -Math.abs(camDist - 380) * 0.2
        const score = balance + Math.min(visibleCount, 6) * 28 + Math.min(minDist, 420) * 0.25 + moveScore - r * 0.08
        if (score > bestScore) {
          bestScore = score
          bestX = cx
          bestY = cy
        }
      }
    }

    if (bestScore > -Infinity) return { x: bestX, y: bestY }

    // Çok nadir dolulukta biraz daha geniş çemberde çakışmasız yer bul.
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2 + rng() * 0.15
      const cx = Math.cos(a) * (SKY_DOME_R + 120)
      const cy = Math.sin(a) * (SKY_DOME_R + 40)
      let ok = true
      for (let j = 0; j < obstacles.length; j++) {
        if (Math.hypot(obstacles[j].cx - cx, obstacles[j].cy - cy) < MIN_GROUP_SEP) { ok = false; break }
      }
      if (ok) return { x: cx, y: cy }
    }
    return { x: -cameraX * 0.5, y: -cameraY * 0.5 }
  }

  const placeFormingForNextStar = (): void => {
    const idx = active.stars.length
    const next = activePlan.stars[Math.min(idx, activePlan.stars.length - 1)]
    forming.x = next.x
    forming.y = next.y
    forming.charge = 0.08
    forming.pulse = 0.45
    forming.dimPulse = 0
    forming.chars = 0
    forming.previewNeighbors = edgesForNextIndex(activePlan, idx)
  }

  const closeAndStartNew = (commitPendingStar: boolean): void => {
    if (commitPendingStar && active.stars.length < active.targetSize && (forming.charge > 0.14 || active.stars.length < 3)) {
      const idx = active.stars.length
      const mag = clamp(0.58 + forming.charge * 0.42, 0.58, 1)
      active.stars.push({ x: forming.x, y: forming.y, mag, glow: 0.9 })
      for (const prev of edgesForNextIndex(activePlan, idx)) {
        active.edges.push({ a: prev, b: idx, progress: 0 })
      }
    }

    const { name, code } = nextCatalogName()
    active.name = name
    active.code = code
    active.finished = true
    active.labelAlpha = 0

    // Gökyüzü dolduğunda en eski tamamlanmış takımyıldızlar yavaşça söner.
    const liveFinished = groups.filter((g) => g.finished && !g.fading)
    if (liveFinished.length > MAX_FINISHED) {
      const excess = liveFinished.length - MAX_FINISHED
      for (let i = 0; i < excess; i++) liveFinished[i].fading = true
    }

    const spot = pickEmptySkyRegion()
    activePlan = instantiateShape(spot.x, spot.y)
    active = createActiveGroup(spot.x, spot.y, activePlan, 1)
    placeFormingForNextStar()
    forming.charge = 0.16

    camFromX = cameraX
    camFromY = cameraY
    camToX = spot.x
    camToY = spot.y
    camElapsed = 0
    camDuration = 1650
    driftEnergy = Math.max(driftEnergy, 0.8)
  }

  const completeFormingStar = (): void => {
    const newIndex = active.stars.length
    const planned = activePlan.stars[newIndex]
    const mag = clamp(0.58 + forming.charge * 0.42, 0.58, 1)
    const sx = planned ? planned.x : forming.x
    const sy = planned ? planned.y : forming.y
    active.stars.push({ x: sx, y: sy, mag: planned ? Math.max(mag, planned.mag * 0.85) : mag, glow: 1 })

    for (const prev of edgesForNextIndex(activePlan, newIndex)) {
      active.edges.push({ a: prev, b: newIndex, progress: 0 })
    }

    // Hedef yıldız sayısına (6–11) ulaşınca takımyıldız kendiliğinden kapanır ve adlandırılır.
    if (active.stars.length >= active.targetSize) {
      closeAndStartNew(false)
      return
    }
    placeFormingForNextStar()
  }

  return {
    get fieldStars() { return fieldStars },
    get groups() { return groups },
    get active() { return active },
    get forming() { return forming },
    get cameraX() { return cameraX },
    get cameraY() { return cameraY },
    get rotation() { return rotation },
    get driftEnergy() { return driftEnergy },
    get completedCount() { return groups.filter((g) => g.finished && !g.fading).length },
    get totalStars() {
      let sum = 0
      for (const g of groups) if (!g.fading) sum += g.stars.length
      return sum
    },

    input(kind) {
      if (kind === 'enter') {
        closeAndStartNew(true)
        return
      }
      if (kind === 'char') {
        forming.chars += 1
        forming.charge = clamp(forming.charge + CHARGE_STEP, 0, 1)
        forming.pulse = 1
        forming.dimPulse = 0
        driftEnergy = 1
        if (forming.chars >= AUTO_COMPLETE_CHARS) completeFormingStar()
        return
      }
      if (kind === 'space') {
        completeFormingStar()
        driftEnergy = 1
        return
      }
      if (kind === 'backspace') {
        forming.chars = Math.max(0, forming.chars - 1)
        forming.charge = clamp(forming.charge - CHARGE_STEP, 0, 1)
        forming.dimPulse = 1
        forming.pulse = 0
        driftEnergy = Math.max(driftEnergy, 0.6)
      }
    },

    step(dtMs) {
      if (dtMs <= 0) return
      const dtSec = dtMs / 1000

      if (driftEnergy > 0) {
        rotation += driftEnergy * 0.008 * dtSec
        driftEnergy = Math.max(0, driftEnergy - dtSec * 0.42)
      }

      if (camDuration > 0) {
        camElapsed += dtMs
        const u = easeInOutCubic(camElapsed / camDuration)
        cameraX = lerp(camFromX, camToX, u)
        cameraY = lerp(camFromY, camToY, u)
        if (camElapsed >= camDuration) {
          cameraX = camToX
          cameraY = camToY
          camDuration = 0
          camElapsed = 0
        }
      }

      if (forming.pulse > 0) forming.pulse = Math.max(0, forming.pulse - dtSec * 2.4)
      if (forming.dimPulse > 0) forming.dimPulse = Math.max(0, forming.dimPulse - dtSec * 2.6)

      for (let i = groups.length - 1; i >= 0; i--) {
        const g = groups[i]
        for (let s = 0; s < g.stars.length; s++) {
          if (g.stars[s].glow > 0) g.stars[s].glow = Math.max(0, g.stars[s].glow - dtSec * 1.4)
        }
        for (let e = 0; e < g.edges.length; e++) {
          if (g.edges[e].progress < 1) g.edges[e].progress = Math.min(1, g.edges[e].progress + dtSec * 2.4)
        }
        if (g.finished && g.labelAlpha < 1) g.labelAlpha = Math.min(1, g.labelAlpha + dtSec * 1.5)
        if (g.fading) {
          g.fadeAlpha = Math.max(0, g.fadeAlpha - dtSec * 0.48)
          if (g.fadeAlpha === 0) groups.splice(i, 1)
        }
      }
    },

    isMoving() {
      if (driftEnergy > 0 || camDuration > 0 || forming.pulse > 0 || forming.dimPulse > 0) return true
      for (let i = 0; i < groups.length; i++) {
        const g = groups[i]
        if (g.fading || (g.finished && g.labelAlpha < 1)) return true
        for (let s = 0; s < g.stars.length; s++) if (g.stars[s].glow > 0) return true
        for (let e = 0; e < g.edges.length; e++) if (g.edges[e].progress < 1) return true
      }
      return false
    }
  }
}
