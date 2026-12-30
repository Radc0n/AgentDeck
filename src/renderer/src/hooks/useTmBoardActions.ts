import type { TmAgentView, TmRunView } from '../../../shared/tmBoard'
import type { Terminal } from '../global'
import { useWorkspaceStore } from '../store/workspace'
import {
  hostKeyForRun,
  nextTerminalOrder,
  parentTerminalId,
  VIEWER_ORDER_BASE
} from '../tmAgentStrip'
import { agentTabKey, agentTabName } from '../tmBoardModel'

/** Aynı ajan için eşzamanlı ikinci açılışı engeller. */
const pendingAgentKeys = new Set<string>()

/** Preload henüz tmBoard'u açmadıysa board pasif kalır. */
export function hasTmBoard(): boolean {
  return typeof window !== 'undefined' && window.tmBoard !== undefined
}

function findAgentTab(projectId: string, runId: string, agent: string): string | null {
  const state = useWorkspaceStore.getState()
  const project = state.projects.find((item) => item.id === projectId)
  if (!project) {
    return null
  }
  for (const [terminalId, ref] of Object.entries(state.tmAgentTabByTerminalId)) {
    if (
      ref.runId === runId &&
      ref.agent === agent &&
      project.terminals.some((terminal) => terminal.id === terminalId)
    ) {
      return terminalId
    }
  }
  return null
}

/**
 * Ajanın salt-okunur izleme terminalini gösterir. Süreç yalnızca ilk tıklamada başlar;
 * terminal sekme satırında değil, ana sekmenin ajan şeridinde durur.
 */
export async function openAgentTab(
  projectId: string,
  run: TmRunView,
  agent: TmAgentView
): Promise<string | null> {
  const showStrip = (): void => {
    const state = useWorkspaceStore.getState()
    const project = state.projects.find((item) => item.id === projectId)
    if (project) {
      state.setTmHostOpen(hostKeyForRun(run, project.terminals), true)
    }
  }

  const existing = findAgentTab(projectId, run.runId, agent.name)
  if (existing) {
    useWorkspaceStore.getState().setActiveTerminal(projectId, existing)
    showStrip()
    return existing
  }

  const key = agentTabKey(run.runId, agent.name)
  if (pendingAgentKeys.has(key) || !hasTmBoard()) {
    return null
  }
  pendingAgentKeys.add(key)
  const ref = { runId: run.runId, agent: agent.name }

  try {
    const terminalId = crypto.randomUUID()
    const result = await window.tmBoard.openAgentTerminal({
      terminalId,
      runId: run.runId,
      agent: agent.name
    })
    const state = useWorkspaceStore.getState()
    const project = state.projects.find((item) => item.id === projectId)
    if (!project) {
      void window.agentdeck.killTerminal({ terminalId })
      return null
    }
    const terminal: Terminal = {
      id: terminalId,
      name: agentTabName(agent, run.board?.units ?? []),
      profile: result.profile,
      cwd: result.cwd,
      order: VIEWER_ORDER_BASE + project.terminals.length,
      ephemeral: true
    }
    state.registerTmAgentTab(terminalId, ref)
    state.addTerminal(projectId, terminal)
    showStrip()
    return terminalId
  } catch (error) {
    console.error('Ajan terminali açılamadı:', error)
    return null
  } finally {
    pendingAgentKeys.delete(key)
  }
}

/** İzleme terminalini kapatır; o an görünüyorsa ana sekmeye döner. Ajan çalışmaya devam eder. */
export function closeAgentTab(terminalId: string): void {
  const state = useWorkspaceStore.getState()
  const ref = state.tmAgentTabByTerminalId[terminalId]
  const project = state.projects.find((item) =>
    item.terminals.some((terminal) => terminal.id === terminalId)
  )
  if (!project) {
    return
  }
  const run = state.tmRuns.find((item) => item.runId === ref?.runId)
  const parentId = run ? parentTerminalId(run, project.terminals) : null
  if (parentId && state.activeTerminalByProjectId[project.id] === terminalId) {
    state.setActiveTerminal(project.id, parentId)
  }
  state.removeTerminal(project.id, terminalId)
  void window.agentdeck
    .killTerminal({ terminalId })
    .catch((error) => console.error('Ajan terminali kapatılamadı:', error))
}

/** Koşu bitince o koşunun bütün izleme terminallerini kaldırır. */
export function closeRunAgentTabs(runId: string): void {
  const tabs = useWorkspaceStore.getState().tmAgentTabByTerminalId
  for (const [terminalId, ref] of Object.entries(tabs)) {
    if (ref.runId === runId) {
      closeAgentTab(terminalId)
    }
  }
}

/** Projede yeni terminal_manager run'ı için Claude terminali açar ve Terminaller'e geçer. */
export async function openNewRunTerminal(projectId: string): Promise<void> {
  if (!hasTmBoard()) {
    return
  }
  try {
    const terminalId = crypto.randomUUID()
    const result = await window.tmBoard.newRunTerminal({ terminalId, projectId })
    const state = useWorkspaceStore.getState()
    const project = state.projects.find((item) => item.id === projectId)
    if (!project) {
      void window.agentdeck.killTerminal({ terminalId })
      return
    }
    const terminal: Terminal = {
      id: terminalId,
      name: result.name || 'Yeni run',
      profile: result.profile,
      cwd: result.cwd,
      order: nextTerminalOrder(project.terminals)
    }
    state.addTerminal(projectId, terminal)
    state.setViewMode(projectId, 'terminals')
  } catch (error) {
    console.error('Yeni run terminali açılamadı:', error)
  }
}
