import { clamp, easeOutCubic, lerp, seededRandom } from '../theme'
import { createTypist, type Typist } from '../typist'
import type { SceneInput } from '../types'
import { buildInitialGraphData, shuffleSeeded } from './notesData'
import {
  findFreeNeighborPos,
  settleInitialLayout,
  stepLocalRelax,
  type GraphEdge,
  type GraphNode,
  type LinkPulse
} from './notesLayout'
import { NEWBORN_TEMPLATES, NOTE_SCRIPTS, type NewbornTemplate, type NoteScript } from './notesScripts'

export type { GraphEdge, GraphNode, LinkPulse }
export interface RetiringNote extends GraphNode {
  readonly endpoints: readonly { x: number; y: number }[]
}

export type NotesPhase = 'open' | 'closing' | 'travel' | 'hover' | 'opening'

export interface NotesModel {
  readonly retiringNodes: readonly RetiringNote[]
  readonly nodes: readonly GraphNode[]
  readonly edges: readonly GraphEdge[]
  readonly pulses: readonly LinkPulse[]
  readonly activeId: number
  readonly hoveredId: number
  readonly phase: NotesPhase
  readonly cardProgress: number
  readonly dimFactor: number
  readonly cameraX: number
  readonly cameraY: number
  readonly cameraZoom: number
  readonly clickRing: number
  readonly activeText: string
  readonly activeCaret: number
  readonly activeInitialLen: number
  readonly recentLinkBanner: string
  readonly recentLinkFade: number
  readonly queuedCount: number
  readonly totalTypedChars: number
  readonly cardOnLeft: boolean
  input(kind: SceneInput): void
  step(dtMs: number): void
  isMoving(): boolean
}

const DIM_FOCUSED = 0.84
const ZOOM_OVERVIEW = 0.94
const ZOOM_OPEN = 1.74
const camOverviewX = (x: number): number => x * 0.28
const camOverviewY = (y: number): number => y * 0.22

export function createNotesModel(seed: number): NotesModel {
  const rng = seededRandom(seed ^ 0x55aa3311)
  const initial = buildInitialGraphData(seed)
  const nodes: GraphNode[] = initial.notes.map((item) => ({
    id: item.id,
    title: item.title,
    cluster: item.cluster,
    tags: item.tags,
    hub: item.hub,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    degree: 0,
    neighbors: [],
    birth: 1
  }))

  const newbornSlots: number[] = []
  const retiringNodes: RetiringNote[] = []
  const byTitle = new Map<string, number>()
  for (const n of nodes) byTitle.set(n.title.toLowerCase(), n.id)

  const edgeLookup = new Set<string>()
  const edges: GraphEdge[] = []
  const addEdge = (a: number, b: number, animate: boolean): GraphEdge | null => {
    if (a === b || a < 0 || b < 0 || a >= nodes.length || b >= nodes.length) return null
    const lo = Math.min(a, b)
    const hi = Math.max(a, b)
    const key = `${lo}:${hi}`
    if (edgeLookup.has(key)) return null
    edgeLookup.add(key)
    const edge: GraphEdge = { a: lo, b: hi, progress: animate ? 0 : 1, fresh: animate ? 1 : 0 }
    edges.push(edge)
    nodes[lo].neighbors.push(hi)
    nodes[hi].neighbors.push(lo)
    nodes[lo].degree += 1
    nodes[hi].degree += 1
    return edge
  }

  for (const [a, b] of initial.edges) addEdge(a, b, false)
  settleInitialLayout(nodes, edges, seed)

  const scripts: NoteScript[] = shuffleSeeded(NOTE_SCRIPTS, seed ^ 0x1337)
  const newborns: NewbornTemplate[] = shuffleSeeded(NEWBORN_TEMPLATES, seed ^ 0xbeef)
  let scriptCursor = 0
  let newbornCursor = 0

  const pulses: LinkPulse[] = []
  const relaxSet = new Set<number>()
  let relaxEnergy = 0

  const markLocalRelax = (centerId: number, energy: number): void => {
    relaxSet.add(centerId)
    const center = nodes[centerId]
    if (center) {
      for (const n1 of center.neighbors) {
        relaxSet.add(n1)
        const n1Node = nodes[n1]
        if (n1Node) for (const n2 of n1Node.neighbors) relaxSet.add(n2)
      }
    }
    relaxEnergy = Math.max(relaxEnergy, energy)
  }

  const firstScript = scripts[0]
  let activeId = byTitle.get(firstScript.targetTitle.toLowerCase()) ?? 0
  let hoveredId = activeId
  let nextTargetId = activeId
  let nextScript: NoteScript | null = null

  let typist: Typist = createTypist([{ initial: firstScript.initial, text: firstScript.text }])
  let activeInitialLen = Array.from(firstScript.initial).length
  let seenLinks = new Set<string>()
  let recentLinkBanner = ''
  let recentLinkFade = 0
  let totalTypedChars = 0

  let phase: NotesPhase = 'open'
  let phaseElapsed = 0
  let phaseDuration = 0
  let cardProgress = 1
  let dimFactor = DIM_FOCUSED
  let completeHoldMs = 0
  let clickRing = 0
  let cardOnLeft = nodes[activeId].x > 40

  const startNode = nodes[activeId]
  let cameraX = startNode.x
  let cameraY = startNode.y
  let cameraZoom = ZOOM_OPEN
  let targetCamX = cameraX
  let targetCamY = cameraY
  let targetCamZoom = ZOOM_OPEN

  const pendingKeys: SceneInput[] = []

  const checkCompletedLinks = (): void => {
    const typedPart = Array.from(typist.text).slice(activeInitialLen).join('')
    const re = /\[\[([^[\]]+)\]\]/g
    let match: RegExpExecArray | null
    while ((match = re.exec(typedPart)) !== null) {
      const lower = match[1].trim().toLowerCase()
      if (seenLinks.has(lower)) continue
      seenLinks.add(lower)
      const targetId = byTitle.get(lower)
      if (targetId === undefined || targetId === activeId) continue
      const created = addEdge(activeId, targetId, true)
      if (!created) {
        const related = nodes[targetId].neighbors.find((id) => id !== activeId && !nodes[activeId].neighbors.includes(id))
        if (related !== undefined) addEdge(activeId, related, true)
      }
      pulses.push({ fromId: activeId, toId: targetId, progress: 0, duration: 920, arrival: 0 })
      markLocalRelax(activeId, 0.78)
      markLocalRelax(targetId, 0.65)
      recentLinkBanner = created ? `+ linked [[${nodes[targetId].title}]]` : `linked [[${nodes[targetId].title}]]`
      recentLinkFade = 1
    }
  }

  const loadScriptOnNode = (nodeId: number, initialText: string, bodyText: string): void => {
    activeId = nodeId
    hoveredId = nodeId
    cardOnLeft = nodes[nodeId].x > 40
    typist = createTypist([{ initial: initialText, text: bodyText }])
    activeInitialLen = Array.from(initialText).length
    seenLinks = new Set<string>()
  }

  const pickNextScript = (): { targetId: number; script: NoteScript } => {
    for (let tries = 0; tries < scripts.length; tries++) {
      scriptCursor = (scriptCursor + 1) % scripts.length
      const cand = scripts[scriptCursor]
      const id = byTitle.get(cand.targetTitle.toLowerCase())
      if (id !== undefined && id !== activeId) return { targetId: id, script: cand }
    }
    return { targetId: (activeId + 7) % nodes.length, script: scripts[0] }
  }

  const startTransitionToNext = (): void => {
    const picked = pickNextScript()
    nextTargetId = picked.targetId
    nextScript = picked.script

    phase = 'closing'
    phaseElapsed = 0
    phaseDuration = 150
    completeHoldMs = 0
    targetCamZoom = ZOOM_OVERVIEW
    const cur = nodes[activeId]
    const dst = nodes[nextTargetId]
    targetCamX = camOverviewX(lerp(cur.x, dst.x, 0.45))
    targetCamY = camOverviewY(lerp(cur.y, dst.y, 0.45))
  }

  const applyKeyDirect = (kind: SceneInput): void => {
    if (kind === 'backspace') {
      const prevLen = typist.caret
      typist.input('backspace')
      if (typist.caret < prevLen) totalTypedChars = Math.max(0, totalTypedChars - 1)
      completeHoldMs = 0
      return
    }
    if (kind === 'char' || kind === 'space') {
      if (typist.complete) {
        startTransitionToNext()
        pendingKeys.push(kind)
        return
      }
      const prevLen = typist.caret
      typist.input(kind)
      if (typist.caret > prevLen) totalTypedChars += 1
      checkCompletedLinks()
      if (typist.complete) completeHoldMs = 260
    }
  }

  const spawnNewbornNote = (): void => {
    const tpl = newborns[newbornCursor % newborns.length]
    const cycle = Math.floor(newbornCursor / newborns.length)
    newbornCursor += 1

    const topics = ['Rendering', 'Typography', 'Navigation', 'Accessibility', 'Interaction', 'Layout', 'Color', 'Motion', 'Forms', 'Search', 'Storage', 'Testing', 'Performance', 'Localization', 'Components', 'State', 'Events', 'Caching', 'Routing', 'Validation']
    const studies = ['Field Notes', 'Design Review', 'Implementation Guide', 'Failure Analysis', 'Migration Plan', 'Usage Patterns', 'Quality Checklist', 'Research Summary', 'Compatibility Review', 'Release Notes']
    const title = cycle === 0 ? tpl.title : `${topics[(newbornCursor - newborns.length - 1) % topics.length]} ${studies[Math.floor((newbornCursor - newborns.length - 1) / topics.length) % studies.length]}`
    const pos = findFreeNeighborPos(nodes, nodes[activeId], rng)
    let id = nodes.length
    if (newbornSlots.length >= 40) {
      const oldest = newbornSlots.findIndex((slot) => slot !== activeId && slot !== nextTargetId)
      id = newbornSlots.splice(Math.max(0, oldest), 1)[0]
      const old = nodes[id]
      retiringNodes.push({ ...old, neighbors: [...old.neighbors], endpoints: old.neighbors.map((id) => ({ x: nodes[id].x, y: nodes[id].y })), birth: 1 })
      if (retiringNodes.length > 8) retiringNodes.shift()
      byTitle.delete(old.title.toLowerCase())
      for (let i = edges.length - 1; i >= 0; i--) {
        const e = edges[i]
        if (e.a !== id && e.b !== id) continue
        edgeLookup.delete(`${e.a}:${e.b}`)
        const peer = nodes[e.a === id ? e.b : e.a]
        const neighborIndex = peer.neighbors.indexOf(id)
        if (neighborIndex >= 0) peer.neighbors.splice(neighborIndex, 1)
        peer.degree = peer.neighbors.length
        edges.splice(i, 1)
      }
      for (let i = pulses.length - 1; i >= 0; i--) {
        if (pulses[i].fromId === id || pulses[i].toId === id) pulses.splice(i, 1)
      }
      relaxSet.delete(id)
    }
    newbornSlots.push(id)
    const newborn: GraphNode = {
      id,
      title,
      cluster: tpl.cluster,
      tags: tpl.tags,
      hub: false,
      x: pos.x,
      y: pos.y,
      vx: 0,
      vy: 0,
      degree: 0,
      neighbors: [],
      birth: 0
    }
    nodes[id] = newborn
    byTitle.set(title.toLowerCase(), id)

    const targets: number[] = [activeId]
    for (const relTitle of tpl.related) {
      const rid = byTitle.get(relTitle.toLowerCase())
      if (rid !== undefined && rid !== id && !targets.includes(rid)) targets.push(rid)
      if (targets.length >= 4) break
    }
    while (targets.length < 3) {
      const fallback = (activeId + targets.length * 13) % (nodes.length - 1)
      if (!targets.includes(fallback)) targets.push(fallback)
    }

    for (const tid of targets) {
      addEdge(id, tid, true)
      pulses.push({ fromId: id, toId: tid, progress: 0, duration: 1120, arrival: 0 })
    }
    markLocalRelax(id, 0.95)
    for (const tid of targets) markLocalRelax(tid, 0.55)

    nextTargetId = id
    nextScript = { targetTitle: title, initial: tpl.initial, text: tpl.text }
    completeHoldMs = 0
    hoveredId = id
    phase = 'travel'
    phaseElapsed = 0
    phaseDuration = 210
    cardProgress = 0.15
    targetCamX = newborn.x
    targetCamY = newborn.y
    targetCamZoom = ZOOM_OPEN
    recentLinkBanner = `new note · ${targets.length} links`
    recentLinkFade = 1
  }

  const advancePhase = (dtMs: number): void => {
    if (phase === 'open') {
      if (completeHoldMs > 0) {
        completeHoldMs = Math.max(0, completeHoldMs - dtMs)
        if (completeHoldMs === 0 && typist.complete) startTransitionToNext()
      }
      return
    }

    phaseElapsed += dtMs * (pendingKeys.length > 0 ? 1.3 : 1.0)
    const t = clamp(phaseElapsed / Math.max(1, phaseDuration))

    if (phase === 'closing') {
      cardProgress = 1 - easeOutCubic(t)
      if (t >= 1) {
        cardProgress = 0
        // Gidilecek not baştan işaretlenir; göz kamerayla birlikte oraya varır.
        hoveredId = nextTargetId
        phase = 'travel'
        phaseElapsed = 0
        phaseDuration = 205
      }
      return
    }

    if (phase === 'travel') {
      if (t >= 1) {
        phase = 'hover'
        phaseElapsed = 0
        phaseDuration = 135
      }
      return
    }

    if (phase === 'hover') {
      const dst = nodes[nextTargetId]
      hoveredId = nextTargetId
      if (t >= 0.68 && clickRing === 0) clickRing = 1
      if (t >= 1) {
        if (nextScript) {
          loadScriptOnNode(nextTargetId, nextScript.initial, nextScript.text)
          nextScript = null
        } else {
          activeId = nextTargetId
        }
        targetCamX = dst.x
        targetCamY = dst.y
        targetCamZoom = ZOOM_OPEN
        phase = 'opening'
        phaseElapsed = 0
        phaseDuration = 170
      }
      return
    }

    if (phase === 'opening') {
      cardProgress = easeOutCubic(t)
      if (t >= 1) {
        cardProgress = 1
        phase = 'open'
        phaseElapsed = 0
        phaseDuration = 0
        while (pendingKeys.length > 0 && phase === 'open') applyKeyDirect(pendingKeys.shift()!)
      }
    }
  }

  return {
    get retiringNodes() { return retiringNodes },
    get nodes() { return nodes },
    get edges() { return edges },
    get pulses() { return pulses },
    get activeId() { return activeId },
    get hoveredId() { return hoveredId },
    get phase() { return phase },
    get cardProgress() { return cardProgress },
    get dimFactor() { return dimFactor },
    get cameraX() { return cameraX },
    get cameraY() { return cameraY },
    get cameraZoom() { return cameraZoom },
    get clickRing() { return clickRing },
    get activeText() { return typist.text },
    get activeCaret() { return typist.caret },
    get activeInitialLen() { return activeInitialLen },
    get recentLinkBanner() { return recentLinkBanner },
    get recentLinkFade() { return recentLinkFade },
    get queuedCount() { return pendingKeys.length },
    get totalTypedChars() { return totalTypedChars },
    get cardOnLeft() { return cardOnLeft },

    input(kind) {
      if (kind === 'enter') {
        spawnNewbornNote()
        return
      }
      if (phase === 'open') applyKeyDirect(kind)
      else pendingKeys.push(kind)
    },

    step(dtMs) {
      if (dtMs <= 0) return
      const dtSec = dtMs / 1000
      for (let i = retiringNodes.length - 1; i >= 0; i--) {
        retiringNodes[i].birth = Math.max(0, retiringNodes[i].birth - dtMs / 250)
        if (retiringNodes[i].birth === 0) retiringNodes.splice(i, 1)
      }
      advancePhase(dtMs)
      relaxEnergy = stepLocalRelax(nodes, relaxSet, relaxEnergy, dtSec)

      if (phase === 'open' && relaxEnergy > 0.001) {
        const cur = nodes[activeId]
        targetCamX = cur.x
        targetCamY = cur.y
      }

      const camLerp = 1 - Math.exp(-dtSec * 7.2)
      cameraX += (targetCamX - cameraX) * camLerp
      cameraY += (targetCamY - cameraY) * camLerp
      cameraZoom += (targetCamZoom - cameraZoom) * camLerp
      if (Math.abs(targetCamX - cameraX) < 0.25) cameraX = targetCamX
      if (Math.abs(targetCamY - cameraY) < 0.25) cameraY = targetCamY
      if (Math.abs(targetCamZoom - cameraZoom) < 0.001) cameraZoom = targetCamZoom

      const dimTarget = hoveredId >= 0 ? DIM_FOCUSED : 0
      dimFactor += (dimTarget - dimFactor) * (1 - Math.exp(-dtSec * 9))
      if (Math.abs(dimTarget - dimFactor) < 0.004) dimFactor = dimTarget

      for (let i = 0; i < nodes.length; i++) {
        if (nodes[i].birth < 1) nodes[i].birth = Math.min(1, nodes[i].birth + dtSec * 3.2)
      }
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i]
        if (e.progress < 1) e.progress = Math.min(1, e.progress + dtSec * 2.6)
        if (e.fresh > 0) e.fresh = Math.max(0, e.fresh - dtSec * 0.45)
      }
      for (let i = pulses.length - 1; i >= 0; i--) {
        const p = pulses[i]
        if (p.progress < 1) p.progress = Math.min(1, p.progress + dtMs / p.duration)
        else {
          p.arrival = Math.min(1, p.arrival + dtSec * 1.9)
          if (p.arrival >= 1) pulses.splice(i, 1)
        }
      }

      if (clickRing > 0) clickRing = Math.max(0, clickRing - dtSec * 2.8)
      if (recentLinkFade > 0) {
        recentLinkFade = Math.max(0, recentLinkFade - dtSec * 0.32)
        if (recentLinkFade === 0) recentLinkBanner = ''
      }
    },

    isMoving() {
      if (retiringNodes.length > 0) return true
      if (phase !== 'open' || completeHoldMs > 0 || relaxEnergy > 0.001) return true
      if (pulses.length > 0 || clickRing > 0 || recentLinkFade > 0) return true
      if (cameraX !== targetCamX || cameraY !== targetCamY || cameraZoom !== targetCamZoom) return true
      const dimTarget = hoveredId >= 0 ? DIM_FOCUSED : 0
      if (Math.abs(dimTarget - dimFactor) > 0.004) return true
      for (let i = 0; i < nodes.length; i++) if (nodes[i].birth < 1) return true
      for (let i = 0; i < edges.length; i++) if (edges[i].progress < 1 || edges[i].fresh > 0) return true
      return false
    }
  }
}
