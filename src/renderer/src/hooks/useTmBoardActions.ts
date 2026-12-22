import type { TmAgentView, TmRunView } from '../../../shared/tmBoard'
import type { Terminal } from '../global'
import { useWorkspaceStore } from '../store/workspace'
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
 * Ajanın salt-okunur izleme sekmesini açar ya da zaten açıksa onu bulur.
 * activate true ise sekme seçilir (kart tıklaması); otomatik açılışta seçim değişmez.
 */
export async function openAgentTab(
  projectId: string,
  run: TmRunView,
  agent: TmAgentView,
  activate: boolean
): Promise<string | null> {
  const existing = findAgentTab(projectId, run.runId, agent.name)
  if (existing) {
    if (activate) {
      useWorkspaceStore.getState().setActiveTerminal(projectId, existing)
    }
    return existing
  }

  const key = agentTabKey(run.runId, agent.name)
  if (pendingAgentKeys.has(key) || !hasTmBoard()) {
    return null
  }
  pendingAgentKeys.add(key)
  const ref = { runId: run.runId, agent: agent.name }
  useWorkspaceStore.getState().markTmAgentOpened(ref)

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
      order: project.terminals.length,
      ephemeral: true
    }
    state.addTerminal(projectId, terminal, { activate })
    state.registerTmAgentTab(terminalId, ref)
    return terminalId
  } catch (error) {
    console.error('Ajan terminali açılamadı:', error)
    return null
  } finally {
    pendingAgentKeys.delete(key)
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
      order: project.terminals.length
    }
    state.addTerminal(projectId, terminal)
    state.setViewMode(projectId, 'terminals')
  } catch (error) {
    console.error('Yeni run terminali açılamadı:', error)
  }
}
