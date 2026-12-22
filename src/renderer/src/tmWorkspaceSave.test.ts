import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Project, Terminal, Workspace } from './global'
import { useWorkspaceStore } from './store/workspace'

const saveWorkspaceMock = vi.fn()

function makeProject(id: string): Project {
  return { id, name: id, path: `/work/${id}`, terminals: [], savedCommands: [], notebooks: [] }
}

function makeTerminal(id: string, ephemeral?: boolean): Terminal {
  return { id, name: id, profile: 'shell', cwd: '/work/p1', order: 0, ...(ephemeral ? { ephemeral } : {}) }
}

beforeEach(() => {
  vi.useFakeTimers()
  saveWorkspaceMock.mockClear()
  ;(globalThis as unknown as { window: unknown }).window = {
    agentdeck: { saveWorkspace: saveWorkspaceMock }
  }
  useWorkspaceStore.setState({
    projects: [makeProject('p1')],
    activeProjectId: 'p1',
    activeTerminalByProjectId: {},
    attentionByTerminalId: {},
    globalNotebooks: [],
    isNotesPanelOpen: false,
    viewModeByProjectId: {},
    tmAgentTabByTerminalId: {},
    tmOpenedAgentKeys: {}
  })
})

afterEach(() => {
  vi.runOnlyPendingTimers()
  vi.useRealTimers()
})

function lastSaved(): Workspace {
  vi.runOnlyPendingTimers()
  return saveWorkspaceMock.mock.calls.at(-1)?.[0] as Workspace
}

describe('geçici ajan sekmeleri kaydedilmez', () => {
  it('ephemeral terminal store’da durur ama kayda girmez', () => {
    const store = useWorkspaceStore.getState()
    store.addTerminal('p1', makeTerminal('normal'))
    store.addTerminal('p1', makeTerminal('agent', true), { activate: false })

    const saved = lastSaved()
    expect(saved.projects[0].terminals.map((terminal) => terminal.id)).toEqual(['normal'])
    expect(useWorkspaceStore.getState().projects[0].terminals).toHaveLength(2)
    expect(useWorkspaceStore.getState().activeTerminalByProjectId.p1).toBe('normal')
  })

  it('başka kayıt tetikleyen işlemlerde de ayıklanır', () => {
    const store = useWorkspaceStore.getState()
    store.addTerminal('p1', makeTerminal('agent', true))
    lastSaved()
    store.toggleNotesPanel()
    expect(lastSaved().projects[0].terminals).toEqual([])
  })

  it('ajan sekmesi kapatılınca eşlemesi silinir, açılmış sayılmaya devam eder', () => {
    const store = useWorkspaceStore.getState()
    store.addTerminal('p1', makeTerminal('agent', true))
    store.registerTmAgentTab('agent', { runId: 'r-20260105', agent: 'api' })
    store.removeTerminal('p1', 'agent')

    const state = useWorkspaceStore.getState()
    expect(state.tmAgentTabByTerminalId).toEqual({})
    expect(state.tmOpenedAgentKeys['r-20260105::api']).toBe(true)
  })

  it('eski (ephemeral alanı olmayan) çalışma alanı aynen yüklenir', () => {
    const old: Workspace = {
      schemaVersion: 1,
      projects: [{ ...makeProject('p1'), terminals: [makeTerminal('t1')] }],
      activeProjectId: 'p1'
    }
    useWorkspaceStore.getState().hydrate(old)
    const state = useWorkspaceStore.getState()
    expect(state.projects.map((project) => project.id)).toEqual(['p1'])
    expect(state.activeProjectId).toBe('p1')
    expect(state.viewModeByProjectId).toEqual({})
  })
})
