import { clamp } from '../theme'
import type { SceneInput } from '../types'
import {
  buildFlowSchedule, buildShuffledOrder, INITIAL_LINKS, WORLD_REGIONS,
  type FlowSpec, type WorldRegion
} from './worldData'
import { routeLatencyMs } from './worldMap'

export interface WorldPacket {
  readonly id: number
  readonly from: number
  readonly to: number
  readonly service: string
  readonly latencyMs: number
  readonly flightMs: number
  fade: number
  progress: number
  recalled: boolean
  recallDurationMs: number
}

export interface RegionRing {
  readonly regionId: number
  progress: number
  readonly durationMs: number
  readonly maxRadius: number
  readonly subtle: boolean
}

export interface WorldLink {
  readonly a: number
  readonly b: number
  reveal: number
}

export interface FlowLogEntry {
  readonly id: number
  readonly fromCode: string
  readonly toCode: string
  readonly latencyMs: number
  readonly service: string
  recalled: boolean
}

export interface RouteSummary {
  readonly key: string
  readonly fromCode: string
  readonly toCode: string
  readonly count: number
  readonly avgLatencyMs: number
}

export interface WorldModel {
  readonly regions: readonly WorldRegion[]
  readonly activeIds: number[]
  readonly links: WorldLink[]
  readonly retiringPackets: WorldPacket[]
  readonly packets: WorldPacket[]
  readonly rings: RegionRing[]
  readonly heat: Float32Array
  readonly regionTraffic: Uint32Array
  readonly logs: FlowLogEntry[]
  readonly latencyHistory: number[]
  sourceId: number
  totalRequests: number
  recalledCount: number
  avgLatencyMs: number
  p95LatencyMs: number
  busiestRoute: RouteSummary | null
  topRoutes: RouteSummary[]
  input(kind: SceneInput): void
  step(dtMs: number): void
  isMoving(): boolean
}

export const MAX_IN_FLIGHT = 28
const MAX_SUBTLE_RINGS = 2
const HEAT_DECAY_MS = 1150
const LINK_REVEAL_MS = 1300
const MAX_LOGS = 9
const MAX_LATENCY_BARS = 26
const INITIAL_HISTORY_COUNT = 34

function linkKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`
}

export function createWorldModel(seed: number): WorldModel {
  const regions = WORLD_REGIONS
  const activeIds = regions.filter((r) => r.initial).map((r) => r.id)
  const dormantQueue = buildShuffledOrder(
    seed,
    regions.filter((r) => !r.initial).map((r) => r.id)
  )
  const schedule: FlowSpec[] = buildFlowSchedule(seed, 1800)

  const linkSet = new Set<string>()
  const links: WorldLink[] = []
  for (const [a, b] of INITIAL_LINKS) {
    linkSet.add(linkKey(a, b))
    links.push({ a, b, reveal: 1 })
  }

  const packets: WorldPacket[] = []
  const retiringPackets: WorldPacket[] = []
  const rings: RegionRing[] = []
  const heat = new Float32Array(regions.length)
  const regionTraffic = new Uint32Array(regions.length)
  const logs: FlowLogEntry[] = []
  const latencyHistory: number[] = []
  const routeCounts = new Map<string, { from: number; to: number; count: number; latSum: number }>()

  let scheduleCursor = 0
  let sourceCursor = 0
  let nextPacketId = 1
  const recentFlows: { id: number; key: string; latency: number }[] = []
  const openedAt = new Map<number, number>()
  let enterCount = 0
  let totalLatencySum = 0
  let totalLatencySamples = 0

  const state: WorldModel = {
    regions,
    activeIds,
    links,
    packets,
    retiringPackets,
    rings,
    heat,
    regionTraffic,
    logs,
    latencyHistory,
    sourceId: activeIds[0],
    totalRequests: 0,
    recalledCount: 0,
    avgLatencyMs: 0,
    p95LatencyMs: 0,
    busiestRoute: null,
    topRoutes: [],
    input,
    step,
    isMoving
  }

  function recomputeRoutes(): void {
    const arr: RouteSummary[] = []
    for (const [key, item] of routeCounts.entries()) {
      if (item.count <= 0) continue
      arr.push({
        key,
        fromCode: regions[item.from].code,
        toCode: regions[item.to].code,
        count: item.count,
        avgLatencyMs: Math.round(item.latSum / item.count)
      })
    }
    arr.sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
    state.topRoutes = arr.slice(0, 4)
    state.busiestRoute = arr[0] ?? null
  }

  function recomputeLatencyStats(): void {
    state.avgLatencyMs = totalLatencySamples > 0 ? Math.round(totalLatencySum / totalLatencySamples) : 0
    if (latencyHistory.length === 0) {
      state.p95LatencyMs = 0
      return
    }
    const sorted = [...latencyHistory].sort((a, b) => a - b)
    state.p95LatencyMs = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.92))]
  }

  function nextSpec(): FlowSpec {
    const spec = schedule[scheduleCursor % schedule.length]
    scheduleCursor += 1
    return spec
  }

  function pickDestination(fromId: number, bias: number): number {
    // Bağlı komşulara ağırlık vererek uzun yazımda haritayı sakin ve okunaklı tut.
    const linked: number[] = []
    for (let i = 0; i < links.length; i++) {
      const l = links[i]
      if (l.a === fromId && activeIds.includes(l.b)) linked.push(l.b)
      else if (l.b === fromId && activeIds.includes(l.a)) linked.push(l.a)
    }
    if (linked.length > 0 && bias % 10 < 6) {
      return linked[bias % linked.length]
    }
    const candidates = activeIds.filter((id) => id !== fromId)
    if (candidates.length === 0) return fromId
    return candidates[bias % candidates.length]
  }

  function recordCompletedFlow(fromId: number, toId: number, spec: FlowSpec, live: boolean): number {
    const rA = regions[fromId]
    const rB = regions[toId]
    const latencyMs = Math.max(16, routeLatencyMs(rA.lon, rA.lat, rB.lon, rB.lat) + spec.jitterMs)
    const id = nextPacketId++

    regionTraffic[fromId] += 1
    if (!live) regionTraffic[toId] += 1
    state.totalRequests += 1
    totalLatencySum += latencyMs
    totalLatencySamples += 1

    latencyHistory.push(latencyMs)
    if (latencyHistory.length > MAX_LATENCY_BARS) latencyHistory.shift()
    const rKey = `${rA.code}-${rB.code}`
    const prev = routeCounts.get(rKey)
    if (prev) {
      prev.count += 1
      prev.latSum += latencyMs
    } else {
      routeCounts.set(rKey, { from: fromId, to: toId, count: 1, latSum: latencyMs })
    }
    recentFlows.push({ id, key: rKey, latency: latencyMs })
    if (recentFlows.length > 256) {
      const expired = recentFlows.shift()!
      totalLatencySum -= expired.latency
      totalLatencySamples--
      const route = routeCounts.get(expired.key)!
      route.count--
      route.latSum -= expired.latency
      if (route.count === 0) routeCounts.delete(expired.key)
    }
    recomputeLatencyStats()
    recomputeRoutes()

    logs.unshift({
      id,
      fromCode: rA.code,
      toCode: rB.code,
      latencyMs,
      service: spec.service,
      recalled: false
    })
    if (logs.length > MAX_LOGS) logs.pop()
    return latencyMs
  }

  function launchPacket(fromId: number, toId: number, spec: FlowSpec): void {
    // Eşzamanlı yay sayısını sınırlayarak hızlı yazımda karışıklığı önle.
    if (packets.length >= MAX_IN_FLIGHT) {
      const retired = packets.shift()!
      retiringPackets.push({ ...retired, fade: 1 })
      if (retiringPackets.length > 16) retiringPackets.shift()
      regionTraffic[retired.to] += 1
      heat[retired.to] = Math.min(1, heat[retired.to] + 0.35)
    }

    const latencyMs = recordCompletedFlow(fromId, toId, spec, true)
    const id = nextPacketId - 1

    packets.push({
      fade: 1,
      id,
      from: fromId,
      to: toId,
      service: spec.service,
      latencyMs,
      flightMs: spec.flightMs,
      progress: 0.03,
      recalled: false,
      recallDurationMs: 1350
    })
    heat[fromId] = Math.min(1, heat[fromId] + 0.52)
  }

  function addLink(a: number, b: number): boolean {
    if (a === b) return false
    const key = linkKey(a, b)
    if (linkSet.has(key)) return false
    linkSet.add(key)
    links.push({ a, b, reveal: 0.05 })
    return true
  }

  function removeRegionLinks(regionId: number): void {
    for (let i = links.length - 1; i >= 0; i--) {
      if (links[i].a === regionId || links[i].b === regionId) {
        linkSet.delete(linkKey(links[i].a, links[i].b))
        links.splice(i, 1)
      }
    }
  }

  function nearestPeers(regionId: number, count: number): number[] {
    const origin = regions[regionId]
    return activeIds
      .filter((id) => id !== regionId)
      .map((id) => ({
        id,
        dist: routeLatencyMs(origin.lon, origin.lat, regions[id].lon, regions[id].lat)
      }))
      .sort((a, b) => a.dist - b.dist)
      .slice(0, count)
      .map((item) => item.id)
  }

  function pushSubtleRing(regionId: number, maxRadius: number, durationMs: number): void {
    let subtleCount = 0
    let oldestSubtle = -1
    for (let i = 0; i < rings.length; i++) {
      if (rings[i].subtle) {
        if (oldestSubtle < 0) oldestSubtle = i
        subtleCount += 1
      }
    }
    if (subtleCount >= MAX_SUBTLE_RINGS && oldestSubtle >= 0) {
      rings.splice(oldestSubtle, 1)
    }
    rings.push({ regionId, progress: 0.05, durationMs, maxRadius, subtle: true })
  }

  function openRegionOrRebalance(): void {
    enterCount++
    if (dormantQueue.length > 0) {
      const targetId = dormantQueue.shift()!
      activeIds.push(targetId)
      openedAt.set(targetId, enterCount)
      state.sourceId = targetId
      sourceCursor = activeIds.indexOf(targetId)
      heat[targetId] = 1

      rings.push({ regionId: targetId, progress: 0.03, durationMs: 2400, maxRadius: 56, subtle: false })

      const peers = nearestPeers(targetId, 3)
      for (const peerId of peers) addLink(targetId, peerId)
      for (let i = 0; i < Math.min(3, peers.length); i++) {
        const peerId = peers[i]
        const spec = nextSpec()
        if (i % 2 === 0) launchPacket(targetId, peerId, spec)
        else launchPacket(peerId, targetId, spec)
      }
      return
    }

    // Tüm 17 bölge açıksa en sakin bölgeyi beklemeye alıp en yoğun bölgede kapasite halkası aç.
    const quietCandidates = activeIds
      .filter((id) => id !== state.sourceId && enterCount - (openedAt.get(id) ?? -10) > 3)
      .sort((a, b) => regionTraffic[a] - regionTraffic[b] || a - b)
    if (quietCandidates.length > 0) {
      const retiredId = quietCandidates[0]
      const idx = activeIds.indexOf(retiredId)
      if (idx >= 0) activeIds.splice(idx, 1)
      removeRegionLinks(retiredId)
      dormantQueue.push(retiredId)
    }

    const busiestId = [...activeIds].sort((a, b) => regionTraffic[b] - regionTraffic[a] || a - b)[0] ?? activeIds[0]
    state.sourceId = busiestId
    sourceCursor = activeIds.indexOf(busiestId)
    heat[busiestId] = 1

    rings.push({ regionId: busiestId, progress: 0.03, durationMs: 2300, maxRadius: 60, subtle: false })
    rings.push({ regionId: busiestId, progress: 0.02, durationMs: 1700, maxRadius: 34, subtle: false })

    const peers = nearestPeers(busiestId, 3)
    for (const peerId of peers) addLink(busiestId, peerId)
    for (let i = 0; i < Math.min(3, peers.length); i++) {
      const peerId = peers[i]
      const spec = nextSpec()
      if (i % 2 === 0) launchPacket(busiestId, peerId, spec)
      else launchPacket(peerId, busiestId, spec)
    }
  }

  function recallLatest(): void {
    for (let i = packets.length - 1; i >= 0; i--) {
      const pkt = packets[i]
      if (pkt.recalled) continue
      pkt.recalled = true
      pkt.recallDurationMs = Math.max(650, Math.round(pkt.progress * 1400))
      state.recalledCount += 1
      state.totalRequests = Math.max(0, state.totalRequests - 1)
      const rKey = `${regions[pkt.from].code}-${regions[pkt.to].code}`
      const entry = routeCounts.get(rKey)
      const sampleIndex = recentFlows.findIndex((sample) => sample.id === pkt.id)
      if (entry && entry.count > 0 && sampleIndex >= 0) {
        recentFlows.splice(sampleIndex, 1)
        totalLatencySum -= pkt.latencyMs
        totalLatencySamples--
        recomputeLatencyStats()
        entry.count -= 1
        entry.latSum = Math.max(0, entry.latSum - pkt.latencyMs)
        recomputeRoutes()
      }
      const logItem = logs.find((item) => item.id === pkt.id)
      if (logItem) logItem.recalled = true
      heat[pkt.from] = Math.min(1, heat[pkt.from] + 0.3)
      return
    }
    if (state.totalRequests > 0) state.totalRequests -= 1
    pushSubtleRing(state.sourceId, 18, 650)
  }

  function switchSource(): void {
    if (activeIds.length <= 1) return
    sourceCursor = (sourceCursor + 1) % activeIds.length
    state.sourceId = activeIds[sourceCursor]
    heat[state.sourceId] = Math.min(1, heat[state.sourceId] + 0.36)
    pushSubtleRing(state.sourceId, 18, 650)
  }

  function input(kind: SceneInput): void {
    if (kind === 'char') {
      const spec = nextSpec()
      const dst = pickDestination(state.sourceId, spec.dstBias)
      launchPacket(state.sourceId, dst, spec)
    } else if (kind === 'space') {
      switchSource()
    } else if (kind === 'backspace') {
      recallLatest()
    } else if (kind === 'enter') {
      openRegionOrRebalance()
    }
  }

  function step(dtMs: number): void {
    if (dtMs <= 0) return

    for (let i = retiringPackets.length - 1; i >= 0; i--) {
      retiringPackets[i].fade = Math.max(0, retiringPackets[i].fade - dtMs / 220)
      if (retiringPackets[i].fade === 0) retiringPackets.splice(i, 1)
    }
    for (let i = packets.length - 1; i >= 0; i--) {
      const pkt = packets[i]
      if (pkt.recalled) {
        pkt.progress -= dtMs / pkt.recallDurationMs
        if (pkt.progress <= 0) {
          heat[pkt.from] = Math.min(1, heat[pkt.from] + 0.25)
          packets.splice(i, 1)
        }
      } else {
        pkt.progress += dtMs / pkt.flightMs
        if (pkt.progress >= 1) {
          heat[pkt.to] = Math.min(1, heat[pkt.to] + 0.65)
          regionTraffic[pkt.to] += 1
          packets.splice(i, 1)
        }
      }
    }

    for (let i = rings.length - 1; i >= 0; i--) {
      rings[i].progress += dtMs / rings[i].durationMs
      if (rings[i].progress >= 1) rings.splice(i, 1)
    }

    for (let i = 0; i < links.length; i++) {
      if (links[i].reveal < 1) {
        links[i].reveal = clamp(links[i].reveal + dtMs / LINK_REVEAL_MS)
      }
    }

    const heatStep = dtMs / HEAT_DECAY_MS
    for (let i = 0; i < heat.length; i++) {
      if (heat[i] > 0) heat[i] = Math.max(0, heat[i] - heatStep)
    }
  }

  function isMoving(): boolean {
    if (retiringPackets.length > 0 || packets.length > 0 || rings.length > 0) return true
    for (let i = 0; i < links.length; i++) {
      if (links[i].reveal < 1) return true
    }
    for (let i = 0; i < heat.length; i++) {
      if (heat[i] > 0) return true
    }
    return false
  }

  // Başlangıçta tüm panellerde tutarlı, sakin bir geçmiş hazırla (uçuşta paket yok).
  for (let i = 0; i < INITIAL_HISTORY_COUNT; i++) {
    const spec = nextSpec()
    const src = activeIds[(i * 3 + (spec.dstBias % activeIds.length)) % activeIds.length]
    const dst = pickDestination(src, spec.dstBias)
    recordCompletedFlow(src, dst, spec, false)
  }
  state.sourceId = activeIds[0]
  sourceCursor = 0

  return state
}
