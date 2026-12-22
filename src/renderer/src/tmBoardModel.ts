/**
 * terminal_manager board'u için saf yardımcılar (React/IPC yok; test edilebilir).
 * Dosya biçimleri: src/shared/tmBoard.ts ve board-contract.md.
 */
import type {
  TmAgentState,
  TmAgentView,
  TmBoardUnit,
  TmRunState,
  TmRunView,
  TmTurnSpan
} from '../../shared/tmBoard'
import type { Project } from './global'

export type BoardViewMode = 'terminals' | 'board'

/** Oturum başına bir run için otomatik açılacak en fazla ajan sekmesi. */
export const AGENT_TAB_CAP = 8

export const RUN_STATE_LABELS: Record<TmRunState, string> = {
  active: 'aktif',
  finished: 'bitti',
  stale: 'bayat'
}

export const AGENT_STATE_LABELS: Record<TmAgentState, string> = {
  queued: 'Sırada',
  running: 'Çalışıyor',
  done: 'Bitti',
  partial: 'Kısmi',
  blocked: 'Engelli',
  failed: 'Başarısız'
}

/** Başlıktaki sayaç sırası. */
export const AGENT_STATE_ORDER: TmAgentState[] = [
  'running',
  'queued',
  'done',
  'partial',
  'blocked',
  'failed'
]

// ---------------------------------------------------------------- proje ↔ run

/** Sondaki eğik çizgileri atar (kök "/" kalır). */
export function normalizePath(value: string): string {
  const trimmed = value.replace(/\/+$/, '')
  return trimmed === '' && value.startsWith('/') ? '/' : trimmed
}

/** run.repo'ya eşit ya da onu içeren en uzun proje yolu kazanır; eşleşme yoksa null. */
export function projectIdForRepo(
  repo: string,
  projects: ReadonlyArray<Pick<Project, 'id' | 'path'>>
): string | null {
  const target = normalizePath(repo)
  let bestId: string | null = null
  let bestLength = -1

  for (const project of projects) {
    if (!project.path) {
      continue
    }
    const base = normalizePath(project.path)
    const prefix = base === '/' ? '/' : `${base}/`
    const matches = target === base || target.startsWith(prefix)
    if (matches && base.length > bestLength) {
      bestId = project.id
      bestLength = base.length
    }
  }

  return bestId
}

/** Projeye ait run'lar, snapshot sırasıyla (en yeni başlangıç önce). */
export function runsForProject(
  runs: readonly TmRunView[],
  projects: ReadonlyArray<Pick<Project, 'id' | 'path'>>,
  projectId: string
): TmRunView[] {
  return runs.filter((run) => projectIdForRepo(run.registry.repo, projects) === projectId)
}

function startedMs(run: TmRunView): number {
  const value = Date.parse(run.registry.started_at)
  return Number.isNaN(value) ? 0 : value
}

/** Seçili run hâlâ varsa o; yoksa en yeni aktif, o da yoksa en yeni run. */
export function pickRun(
  runs: readonly TmRunView[],
  selectedRunId?: string | null
): TmRunView | null {
  if (selectedRunId) {
    const selected = runs.find((run) => run.runId === selectedRunId)
    if (selected) {
      return selected
    }
  }
  const newestFirst = [...runs].sort((a, b) => startedMs(b) - startedMs(a))
  return newestFirst.find((run) => run.state === 'active') ?? newestFirst[0] ?? null
}

/** Projenin aktif run'ında çalışan ajan sayısı (anahtar için); aktif run yoksa null. */
export function activeRunBadge(
  runs: readonly TmRunView[],
  projects: ReadonlyArray<Pick<Project, 'id' | 'path'>>,
  projectId: string
): { running: number } | null {
  const active = runsForProject(runs, projects, projectId).filter((run) => run.state === 'active')
  if (active.length === 0) {
    return null
  }
  const running = active.reduce(
    (sum, run) => sum + run.agents.filter((agent) => agent.state === 'running').length,
    0
  )
  return { running }
}

// ---------------------------------------------------------------- dalgalar

export function isAgentFinished(state: TmAgentState): boolean {
  return state !== 'queued' && state !== 'running'
}

export interface BoardLaneCard {
  agent: TmAgentView
  /** Bu dalgada ajanın hizmet ettiği birimler (board sırasıyla). */
  units: TmBoardUnit[]
}

export interface BoardLane {
  id: string
  label: string
  /** 'wave' dalga sayacına girer; 'extra' plansız ek ajanlar (gate/reviewer vb.). */
  kind: 'wave' | 'extra'
  cards: BoardLaneCard[]
}

export const UNPLANNED_WAVE_ID = '-'
export const EXTRA_LANE_ID = '+'

/**
 * board.json dalgalarından şeritler: her dalga bir satır, kartlar o dalganın birimlerinin
 * ajanları (dalga içinde ajan başına tek kart). Dalgasız birimler sona "Planlanmamış",
 * hiçbir birime bağlı olmayan ajanlar en sona "Ek ajanlar" olarak eklenir.
 */
export function buildLanes(run: TmRunView): BoardLane[] {
  const agentsByName = new Map(run.agents.map((agent) => [agent.name, agent]))
  const lanes: BoardLane[] = []
  const placedAgents = new Set<string>()

  const pushLane = (
    id: string,
    label: string,
    kind: BoardLane['kind'],
    units: TmBoardUnit[]
  ): void => {
    const cards: BoardLaneCard[] = []
    const byAgent = new Map<string, BoardLaneCard>()
    for (const unit of units) {
      const agent = agentsByName.get(unit.agent)
      if (!agent) {
        continue
      }
      placedAgents.add(agent.name)
      const existing = byAgent.get(agent.name)
      if (existing) {
        existing.units.push(unit)
      } else {
        const card = { agent, units: [unit] }
        byAgent.set(agent.name, card)
        cards.push(card)
      }
    }
    lanes.push({ id, label, kind, cards })
  }

  const board = run.board
  if (board) {
    const unitsById = new Map(board.units.map((unit) => [unit.id, unit]))
    const wavedUnitIds = new Set<string>()

    for (const wave of board.waves) {
      const units = wave.units
        .map((unitId) => unitsById.get(unitId))
        .filter((unit): unit is TmBoardUnit => unit !== undefined)
      units.forEach((unit) => wavedUnitIds.add(unit.id))
      pushLane(wave.id, wave.label || wave.id, 'wave', units)
    }

    const unplanned = board.units.filter((unit) => !wavedUnitIds.has(unit.id))
    if (unplanned.length > 0) {
      pushLane(UNPLANNED_WAVE_ID, 'Planlanmamış', 'wave', unplanned)
    }
  }

  const extra = run.agents.filter((agent) => !placedAgents.has(agent.name))
  if (extra.length > 0) {
    lanes.push({
      id: EXTRA_LANE_ID,
      label: board ? 'Ek ajanlar' : 'Ajanlar',
      kind: board ? 'extra' : 'wave',
      cards: extra.map((agent) => ({ agent, units: [] }))
    })
  }

  return lanes
}

/** "Dalga N / M": N = bitmemiş ajanı olan ilk dalga (1 tabanlı); hepsi bittiyse M. */
export function currentWave(lanes: readonly BoardLane[]): { index: number; total: number } {
  const waves = lanes.filter((lane) => lane.kind === 'wave')
  const total = waves.length
  const open = waves.findIndex((lane) =>
    lane.cards.some((card) => !isAgentFinished(card.agent.state))
  )
  return { index: open === -1 ? total : open + 1, total }
}

export function countByState(agents: readonly TmAgentView[]): Record<TmAgentState, number> {
  const counts: Record<TmAgentState, number> = {
    queued: 0,
    running: 0,
    done: 0,
    partial: 0,
    blocked: 0,
    failed: 0
  }
  for (const agent of agents) {
    counts[agent.state] += 1
  }
  return counts
}

export type VerdictStamp = 'ok' | 'reject' | 'pending' | null

/** DOĞRULANDI / REDDEDİLDİ / KONTROL BEKLİYOR (done veya partial ama karar yok). */
export function verdictStamp(agent: TmAgentView): VerdictStamp {
  if (agent.verdict === 'ok') {
    return 'ok'
  }
  if (agent.verdict === 'reject') {
    return 'reject'
  }
  return agent.state === 'done' || agent.state === 'partial' ? 'pending' : null
}

// ---------------------------------------------------------------- zaman metinleri

function parseMs(value: string | null | undefined): number | null {
  if (!value) {
    return null
  }
  const ms = Date.parse(value)
  return Number.isNaN(ms) ? null : ms
}

/** "az önce", "12 sn önce", "3 dk önce", "2 sa önce", "4 gün önce". */
export function formatRelativeTime(at: string | number | null, nowMs: number): string | null {
  const atMs = typeof at === 'number' ? at : parseMs(at)
  if (atMs === null) {
    return null
  }
  const seconds = Math.floor((nowMs - atMs) / 1000)
  if (seconds < 5) {
    return 'az önce'
  }
  if (seconds < 60) {
    return `${seconds} sn önce`
  }
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) {
    return `${minutes} dk önce`
  }
  const hours = Math.floor(minutes / 60)
  if (hours < 24) {
    return `${hours} sa önce`
  }
  return `${Math.floor(hours / 24)} gün önce`
}

/** "45 sn", "7 dk 5 sn", "25 dk", "1 sa 4 dk". */
export function formatDuration(totalSeconds: number): string {
  const secs = Math.max(0, Math.round(totalSeconds))
  if (secs < 60) {
    return `${secs} sn`
  }
  const minutes = Math.floor(secs / 60)
  if (minutes < 60) {
    const rest = secs % 60
    return minutes < 10 && rest > 0 ? `${minutes} dk ${rest} sn` : `${minutes} dk`
  }
  const hours = Math.floor(minutes / 60)
  const restMinutes = minutes % 60
  return restMinutes > 0 ? `${hours} sa ${restMinutes} dk` : `${hours} sa`
}

/** Kartın son eylem satırı: "Edit App/AppModel.swift · 12 sn önce"; yoksa "-". */
export function lastActionLine(agent: TmAgentView, nowMs: number): string {
  const action = agent.lastAction
  if (!action || !action.text.trim()) {
    return '-'
  }
  const relative = formatRelativeTime(action.at, nowMs)
  return relative ? `${action.text} · ${relative}` : action.text
}

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value)
}

export function formatClock(ms: number, withSeconds = false): string {
  const date = new Date(ms)
  const base = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
  return withSeconds ? `${base}:${pad2(date.getSeconds())}` : base
}

// ---------------------------------------------------------------- Gantt

export type GanttBarTone = 'running' | 'done' | 'partial' | 'failed' | 'lost'

export interface GanttBar {
  turn: number
  leftPct: number
  widthPct: number
  tone: GanttBarTone
  title: string
}

export interface GanttRow {
  agent: string
  state: TmAgentState
  lost: boolean
  bars: GanttBar[]
}

export interface GanttTick {
  pct: number
  label: string
}

export interface GanttModel {
  startMs: number
  endMs: number
  ticks: GanttTick[]
  /** Yalnızca aktif run'da "şimdi" çizgisi; aksi halde null. */
  nowPct: number | null
  rows: GanttRow[]
}

const MIN_RANGE_MS = 60_000
const MIN_BAR_PCT = 0.6
const TICK_STEPS_MS = [
  5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800
].map((seconds) => seconds * 1000)

interface SpanTimes {
  startMs: number
  endMs: number
}

/** Tur çubuğunun başlangıç/bitişi; başlangıç bilinmiyorsa null. */
function spanTimes(
  span: TmTurnSpan,
  nextStartMs: number | null,
  fallbackEndMs: number,
  isActiveRun: boolean,
  nowMs: number
): SpanTimes | null {
  const startMs = parseMs(span.startedAt)
  if (startMs === null) {
    return null
  }
  const endedMs = parseMs(span.endedAt)
  if (endedMs !== null) {
    return { startMs, endMs: Math.max(startMs, endedMs) }
  }
  if (!span.lost) {
    return { startMs, endMs: Math.max(startMs, isActiveRun ? nowMs : fallbackEndMs) }
  }
  return { startMs, endMs: Math.max(startMs, nextStartMs ?? fallbackEndMs) }
}

function barTone(span: TmTurnSpan): GanttBarTone {
  if (span.lost) {
    return 'lost'
  }
  if (span.endedAt === null && span.status === null) {
    return 'running'
  }
  if (span.status === 'SUCCESS') {
    if (span.result === 'DONE') {
      return 'done'
    }
    return 'partial'
  }
  if (span.status === 'RUNNING') {
    return 'running'
  }
  return 'failed'
}

function barTitle(span: TmTurnSpan, times: SpanTimes, tone: GanttBarTone): string {
  const parts = [`Tur ${span.turn}`]
  if (tone === 'running') {
    parts.push('çalışıyor')
  } else if (tone === 'lost') {
    parts.push('kayıp (runner kapandı)')
  } else {
    parts.push([span.status, span.result].filter(Boolean).join(' '))
  }
  const secs = span.secs ?? Math.round((times.endMs - times.startMs) / 1000)
  parts.push(formatDuration(secs))
  parts.push(`${formatClock(times.startMs)} başladı`)
  return parts.join(' · ')
}

/** Eksen için 3–5 etiket: yerel saate hizalı "yuvarlak" adım; olmazsa eşit aralık. */
export function buildTicks(startMs: number, endMs: number): GanttTick[] {
  const range = endMs - startMs
  if (range <= 0) {
    return []
  }
  const offsetMs = -new Date(startMs).getTimezoneOffset() * 60_000

  for (const step of TICK_STEPS_MS) {
    const first = Math.ceil((startMs + offsetMs) / step) * step - offsetMs
    // Aday sayısı aritmetikle; yalnızca seçilen adımın 3–5 etiketi üretilir
    const count = first > endMs ? 0 : Math.floor((endMs - first) / step) + 1
    if (count >= 3 && count <= 5) {
      return Array.from({ length: count }, (_, index) => {
        const t = first + index * step
        return {
          pct: ((t - startMs) / range) * 100,
          label: formatClock(t, step < 60_000)
        }
      })
    }
  }

  const withSeconds = range < 4 * 60_000
  return [0, 1 / 3, 2 / 3, 1].map((fraction) => ({
    pct: fraction * 100,
    label: formatClock(startMs + fraction * range, withSeconds)
  }))
}

/** Gantt ölçeği ve satırları: ajan başına bir satır, tur başına bir çubuk (% konumlar). */
export function buildGantt(run: TmRunView, nowMs: number): GanttModel {
  const isActiveRun = run.state === 'active'
  const runStart = parseMs(run.registry.started_at)
  const runEnd = parseMs(run.registry.ended_at) ?? parseMs(run.summary?.ended_at)
  const lastActivity = parseMs(run.lastActivityAt)

  let minStart = runStart ?? Number.POSITIVE_INFINITY
  let maxEnd = Number.NEGATIVE_INFINITY
  for (const agent of run.agents) {
    for (const span of agent.turns) {
      const start = parseMs(span.startedAt)
      const end = parseMs(span.endedAt)
      if (start !== null) {
        minStart = Math.min(minStart, start)
        maxEnd = Math.max(maxEnd, start)
      }
      if (end !== null) {
        minStart = Math.min(minStart, end)
        maxEnd = Math.max(maxEnd, end)
      }
    }
  }
  if (!Number.isFinite(minStart)) {
    minStart = nowMs
  }

  let endMs: number
  if (isActiveRun) {
    endMs = Math.max(nowMs, maxEnd)
  } else {
    endMs = Math.max(runEnd ?? Number.NEGATIVE_INFINITY, maxEnd, lastActivity ?? Number.NEGATIVE_INFINITY)
    if (!Number.isFinite(endMs)) {
      endMs = minStart
    }
  }
  const startMs = minStart
  if (endMs - startMs < MIN_RANGE_MS) {
    endMs = startMs + MIN_RANGE_MS
  }
  const range = endMs - startMs
  const toPct = (ms: number): number => Math.min(100, Math.max(0, ((ms - startMs) / range) * 100))
  const fallbackEndMs = isActiveRun ? nowMs : endMs

  const rows: GanttRow[] = run.agents.map((agent) => {
    const turns = [...agent.turns].sort((a, b) => a.turn - b.turn)
    const bars: GanttBar[] = []
    turns.forEach((span, index) => {
      const nextStart = parseMs(turns[index + 1]?.startedAt ?? null)
      const times = spanTimes(span, nextStart, fallbackEndMs, isActiveRun, nowMs)
      if (!times) {
        return
      }
      const tone = barTone(span)
      const leftPct = toPct(times.startMs)
      const rawWidth = toPct(times.endMs) - leftPct
      const widthPct = Math.min(100 - leftPct, Math.max(MIN_BAR_PCT, rawWidth))
      bars.push({ turn: span.turn, leftPct, widthPct, tone, title: barTitle(span, times, tone) })
    })
    return { agent: agent.name, state: agent.state, lost: agent.lost, bars }
  })

  return {
    startMs,
    endMs,
    ticks: buildTicks(startMs, endMs),
    nowPct: isActiveRun ? toPct(nowMs) : null,
    rows
  }
}

// ---------------------------------------------------------------- ajan sekmeleri

export interface TmAgentTabRef {
  runId: string
  agent: string
}

export function agentTabKey(runId: string, agent: string): string {
  return `${runId}::${agent}`
}

/** Sekme adı: "api · opus" (model bilinmiyorsa backend, o da yoksa yalnız ad). */
export function agentTabName(agent: TmAgentView, units: readonly TmBoardUnit[] = []): string {
  const model =
    agent.model ??
    units.find((unit) => unit.agent === agent.name && unit.model)?.model ??
    (agent.backend && agent.backend !== '-' ? agent.backend : null)
  return model ? `${agent.name} · ${model}` : agent.name
}

export interface AutoOpenCandidate {
  runId: string
  agent: string
  projectId: string
}

/**
 * Otomatik açılacak ajan sekmeleri: aktif run, eşleşen proje, durum dosyası olan (çalışan ya da
 * bitmiş) ajan, bu oturumda daha önce açılmamış (kullanıcı kapattıysa da), run başına en fazla cap.
 */
export function decideAutoOpen(
  runs: readonly TmRunView[],
  projects: ReadonlyArray<Pick<Project, 'id' | 'path'>>,
  openedKeys: ReadonlySet<string>,
  cap: number = AGENT_TAB_CAP
): AutoOpenCandidate[] {
  const result: AutoOpenCandidate[] = []

  for (const run of runs) {
    if (run.state !== 'active') {
      continue
    }
    const projectId = projectIdForRepo(run.registry.repo, projects)
    if (!projectId) {
      continue
    }
    const prefix = agentTabKey(run.runId, '')
    let used = 0
    for (const key of openedKeys) {
      if (key.startsWith(prefix)) {
        used += 1
      }
    }
    for (const agent of run.agents) {
      if (used >= cap) {
        break
      }
      if (agent.status === null || openedKeys.has(agentTabKey(run.runId, agent.name))) {
        continue
      }
      result.push({ runId: run.runId, agent: agent.name, projectId })
      used += 1
    }
  }

  return result
}

// ---------------------------------------------------------------- kayıt

/** Board'un geçici ajan sekmelerini kayda girmeyecek şekilde ayıklar. */
export function stripEphemeralTerminals(projects: readonly Project[]): Project[] {
  return projects.map((project) =>
    project.terminals.some((terminal) => terminal.ephemeral === true)
      ? { ...project, terminals: project.terminals.filter((terminal) => terminal.ephemeral !== true) }
      : project
  )
}
