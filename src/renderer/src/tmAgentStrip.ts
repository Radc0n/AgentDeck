/**
 * Ajan terminallerinin ana sekmeye bağlanması için saf yardımcılar (React/IPC yok).
 * Bir "host", ajanları okunun altında tutan sekmedir: koşuyu başlatan terminal ya da,
 * o terminal yoksa, koşunun kendi sekmesi.
 */
import type { TmAgentView, TmRunView } from '../../shared/tmBoard'
import type { Project, Terminal, TerminalProfile } from './global'
import { runsForProject, type TmAgentTabRef } from './tmBoardModel'

/** İzleme terminalleri sıralamada hep gerçek sekmelerden sonra gelir. */
export const VIEWER_ORDER_BASE = 1_000_000

export type AgentTone = 'running' | 'queued' | 'done' | 'failed'

export interface AgentHostItem {
  runId: string
  agent: TmAgentView
  tone: AgentTone
  profile: TerminalProfile
  /** Açık izleme terminali; henüz tıklanmadıysa null */
  terminalId: string | null
  /** Bitmiş koşunun Board'dan açılan terminali elle kapatılır */
  closable: boolean
}

export interface AgentHost {
  key: string
  /** Koşuyu başlatan sekme; null ise koşunun kendi sekmesi çizilir */
  terminalId: string | null
  title: string
  items: AgentHostItem[]
  done: number
  total: number
  errors: number
}

export interface AgentTrace {
  done: number
  total: number
  ok: boolean
}

type ProjectRef = Pick<Project, 'id' | 'path'>

/** Kullanıcının açtığı sekmeler (izleme terminalleri hariç). */
export function mainTerminals(terminals: readonly Terminal[]): Terminal[] {
  return terminals.filter((terminal) => terminal.ephemeral !== true)
}

export function nextTerminalOrder(terminals: readonly Terminal[]): number {
  return mainTerminals(terminals).reduce((max, terminal) => Math.max(max, terminal.order + 1), 0)
}

/** Yöneticinin onayladığı ajan artık hata sayılmaz. */
export function isAgentError(agent: TmAgentView): boolean {
  return (agent.state === 'failed' || agent.state === 'blocked') && agent.verdict !== 'ok'
}

export function isAgentFinished(agent: TmAgentView): boolean {
  return agent.state !== 'queued' && agent.state !== 'running'
}

function agentTone(agent: TmAgentView): AgentTone {
  if (isAgentError(agent)) {
    return 'failed'
  }
  return agent.state === 'queued' || agent.state === 'running' ? agent.state : 'done'
}

function agentProfile(agent: TmAgentView): TerminalProfile {
  switch (agent.backend) {
    case 'claude':
    case 'codex':
      return agent.backend
    case 'agy':
      return 'antigravity'
    default:
      return 'shell'
  }
}

/** Koşuyu başlatan sekme bu projede hâlâ açıksa kimliği, değilse null. */
export function parentTerminalId(run: TmRunView, terminals: readonly Terminal[]): string | null {
  const id = run.registry.terminal_id
  return typeof id === 'string' && mainTerminals(terminals).some((terminal) => terminal.id === id)
    ? id
    : null
}

export function hostKeyForRun(run: TmRunView, terminals: readonly Terminal[]): string {
  return parentTerminalId(run, terminals) ?? `run:${run.runId}`
}

/**
 * Projedeki host'lar. Aktif koşunun bütün ajanları, bitmiş koşunun ise yalnızca
 * Board'dan açılmış ajanları listelenir. Hatalı ajanlar başta durur.
 */
export function buildAgentHosts(
  runs: readonly TmRunView[],
  projects: readonly ProjectRef[],
  project: Pick<Project, 'id' | 'terminals'>,
  agentTabs: Readonly<Record<string, TmAgentTabRef>>
): AgentHost[] {
  const hosts = new Map<string, AgentHost>()

  for (const run of runsForProject(runs, projects, project.id)) {
    const isActive = run.state === 'active'
    const openByAgent = new Map<string, string>()
    for (const terminal of project.terminals) {
      const ref = agentTabs[terminal.id]
      if (ref?.runId === run.runId) {
        openByAgent.set(ref.agent, terminal.id)
      }
    }
    const listed = isActive ? run.agents : run.agents.filter((agent) => openByAgent.has(agent.name))
    if (listed.length === 0 && !isActive) {
      continue
    }

    const key = hostKeyForRun(run, project.terminals)
    const host = hosts.get(key) ?? {
      key,
      terminalId: parentTerminalId(run, project.terminals),
      title: run.registry.title || run.runId,
      items: [],
      done: 0,
      total: 0,
      errors: 0
    }
    hosts.set(key, host)
    host.done += run.agents.filter(isAgentFinished).length
    host.total += run.agents.length
    host.errors += isActive ? run.agents.filter(isAgentError).length : 0
    host.items.push(
      ...listed.map((agent) => ({
        runId: run.runId,
        agent,
        tone: agentTone(agent),
        profile: agentProfile(agent),
        terminalId: openByAgent.get(agent.name) ?? null,
        closable: !isActive
      }))
    )
  }

  for (const host of hosts.values()) {
    host.items.sort((a, b) => Number(b.tone === 'failed') - Number(a.tone === 'failed'))
  }
  return [...hosts.values()]
}

/** Etkin terminalin ait olduğu host: kendisi ana sekmedir ya da ajanlarından biridir. */
export function currentHost(
  hosts: readonly AgentHost[],
  activeTerminalId: string | null
): AgentHost | null {
  if (activeTerminalId === null) {
    return null
  }
  return (
    hosts.find(
      (host) =>
        host.terminalId === activeTerminalId ||
        host.items.some((item) => item.terminalId === activeTerminalId)
    ) ?? null
  )
}

/** Sahipsiz koşu sekmesine tıklanınca açılacak ajan: hatalı, sonra çalışan, sonra ilki. */
export function preferredItem(host: AgentHost): AgentHostItem | null {
  return (
    host.items.find((item) => item.tone === 'failed') ??
    host.items.find((item) => item.tone === 'running') ??
    host.items[0] ??
    null
  )
}

/** Bu güncellemede sona eren koşular (biten, bayatlayan ya da listeden düşen). */
export function endedRunIds(prev: readonly TmRunView[], next: readonly TmRunView[]): string[] {
  const states = new Map(next.map((run) => [run.runId, run.state]))
  return prev
    .filter((run) => run.state === 'active' && states.get(run.runId) !== 'active')
    .map((run) => run.runId)
}

/** Bu güncellemede `finish` ile kapanan koşular; ana sekmede iz bırakırlar. */
export function newlyFinishedRunIds(
  prev: readonly TmRunView[],
  next: readonly TmRunView[]
): string[] {
  const open = new Set(prev.filter((run) => run.state !== 'finished').map((run) => run.runId))
  return next.filter((run) => run.state === 'finished' && open.has(run.runId)).map((run) => run.runId)
}

/** Ana sekmedeki "✓ 4/4" izi; runs en yeniden eskiye sıralıdır. */
export function traceForTerminal(
  runs: readonly TmRunView[],
  traces: Readonly<Record<string, true>>,
  terminalId: string
): AgentTrace | null {
  const run = runs.find(
    (item) =>
      item.state === 'finished' && traces[item.runId] && item.registry.terminal_id === terminalId
  )
  if (!run || run.agents.length === 0) {
    return null
  }
  return {
    done: run.agents.filter(isAgentFinished).length,
    total: run.agents.length,
    ok: run.summary?.gate !== 'fail' && !run.agents.some(isAgentError)
  }
}
