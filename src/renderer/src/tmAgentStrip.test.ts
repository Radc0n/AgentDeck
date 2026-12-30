import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TmAgentState, TmAgentView, TmRunState, TmRunView } from '../../shared/tmBoard'
import type { Project, Terminal } from './global'
import { closeRunAgentTabs, openAgentTab } from './hooks/useTmBoardActions'
import { useWorkspaceStore } from './store/workspace'
import {
  buildAgentHosts,
  currentHost,
  endedRunIds,
  newlyFinishedRunIds,
  nextTerminalOrder,
  preferredItem,
  traceForTerminal
} from './tmAgentStrip'

function agent(name: string, state: TmAgentState, extra: Partial<TmAgentView> = {}): TmAgentView {
  return {
    name,
    unitIds: [],
    state,
    lost: false,
    treeUnchanged: false,
    status: null,
    verdict: 'none',
    verdictInfo: null,
    turns: [],
    lastAction: null,
    backend: 'claude',
    model: 'opus',
    ...extra
  }
}

function run(
  runId: string,
  state: TmRunState,
  agents: TmAgentView[],
  terminalId: string | null = 'main',
  extra: Partial<TmRunView> = {}
): TmRunView {
  return {
    runId,
    state,
    registry: {
      version: 1,
      run_id: runId,
      title: `Koşu ${runId}`,
      repo: '/work/p1',
      run_dir: `/tmp/${runId}`,
      plan_file: null,
      started_at: '2026-01-05T10:00:00Z',
      ended_at: null,
      claude_config_dir: '/tmp/cfg',
      terminal_id: terminalId
    },
    board: null,
    agents,
    summary: null,
    stats: {
      agents: agents.length,
      byState: { queued: 0, running: 0, done: 0, partial: 0, blocked: 0, failed: 0 },
      verdictOk: 0,
      verdictReject: 0,
      turns: 0,
      agentSecs: 0,
      wallSecs: 0
    },
    lastActivityAt: null,
    ...extra
  }
}

function terminal(id: string, order: number, ephemeral = false): Terminal {
  return { id, name: id, profile: 'claude', cwd: '/work/p1', order, ...(ephemeral ? { ephemeral } : {}) }
}

function project(terminals: Terminal[]): Project {
  return { id: 'p1', name: 'p1', path: '/work/p1', terminals, savedCommands: [], notebooks: [] }
}

describe('buildAgentHosts', () => {
  it('aktif koşuyu başlatan sekmeye bağlar, biteni sayar, hatalıyı başa alır', () => {
    const p = project([terminal('main', 0)])
    const agents = [
      agent('a', 'done'),
      agent('b', 'running', { backend: 'codex' }),
      agent('c', 'failed'),
      agent('d', 'queued', { backend: null })
    ]
    const [host] = buildAgentHosts([run('r', 'active', agents)], [p], p, {})
    expect(host).toMatchObject({ key: 'main', terminalId: 'main', done: 2, total: 4, errors: 1 })
    expect(host.items.map((item) => item.agent.name)).toEqual(['c', 'a', 'b', 'd'])
    expect(host.items.map((item) => item.profile)).toEqual(['claude', 'claude', 'codex', 'shell'])
  })

  it('yöneticinin onayladığı ajanı hata saymaz', () => {
    const p = project([terminal('main', 0)])
    const agents = [agent('a', 'blocked', { verdict: 'ok' })]
    const [host] = buildAgentHosts([run('r', 'active', agents)], [p], p, {})
    expect(host.errors).toBe(0)
    expect(host.items[0].tone).toBe('done')
  })

  it('başlatan sekme yoksa ya da kapandıysa koşunun kendi sekmesi olur', () => {
    const p = project([terminal('other', 0)])
    const runs = [run('r1', 'active', [agent('a', 'running')]), run('r2', 'active', [], null)]
    expect(buildAgentHosts(runs, [p], p, {}).map((h) => [h.key, h.terminalId])).toEqual([
      ['run:r1', null],
      ['run:r2', null]
    ])
  })

  it('aynı sekmenin iki aktif koşusunu tek sayaçta toplar', () => {
    const p = project([terminal('main', 0)])
    const runs = [
      run('r1', 'active', [agent('a', 'done')]),
      run('r2', 'active', [agent('b', 'running')])
    ]
    const hosts = buildAgentHosts(runs, [p], p, {})
    expect(hosts).toHaveLength(1)
    expect(hosts[0]).toMatchObject({ done: 1, total: 2 })
  })

  it('bitmiş koşudan yalnızca açık terminali olan ajanı gösterir; bayat koşu görünmez', () => {
    const p = project([terminal('main', 0), terminal('v1', 1_000_000, true)])
    const runs = [
      run('r1', 'finished', [agent('a', 'done'), agent('b', 'done')]),
      run('r2', 'stale', [agent('c', 'running')])
    ]
    const hosts = buildAgentHosts(runs, [p], p, { v1: { runId: 'r1', agent: 'b' } })
    expect(hosts).toHaveLength(1)
    expect(hosts[0].items).toMatchObject([{ terminalId: 'v1', closable: true }])
  })

  it('görünen ajandan ana sekmeyi bulur', () => {
    const p = project([terminal('main', 0), terminal('t2', 1), terminal('v1', 1_000_000, true)])
    const hosts = buildAgentHosts([run('r', 'active', [agent('a', 'running')])], [p], p, {
      v1: { runId: 'r', agent: 'a' }
    })
    expect(currentHost(hosts, 'v1')?.key).toBe('main')
    expect(currentHost(hosts, 'main')?.key).toBe('main')
    expect(currentHost(hosts, 't2')).toBeNull()
  })

  it('koşu sekmesi önce hatalıyı, sonra çalışanı açar', () => {
    const p = project([])
    const agents = [agent('a', 'done'), agent('b', 'running')]
    const [host] = buildAgentHosts([run('r', 'active', agents, null)], [p], p, {})
    expect(preferredItem(host)?.agent.name).toBe('b')
  })
})

describe('koşu bitişi', () => {
  it('biten, bayatlayan ve listeden düşen koşuları ayırır', () => {
    const prev = ['a', 'b', 'c', 'd'].map((id) => run(id, 'active', []))
    const next = [run('a', 'finished', []), run('b', 'stale', []), run('d', 'active', [])]
    expect(endedRunIds(prev, next)).toEqual(['a', 'b', 'c'])
    expect(newlyFinishedRunIds(prev, next)).toEqual(['a'])
  })

  it('açılışta zaten bitmiş koşu iz bırakmaz', () => {
    expect(newlyFinishedRunIds([], [run('a', 'finished', [])])).toEqual([])
  })

  it('iz en yeni biten koşuyu gösterir, gate başarısızsa kırmızıdır', () => {
    const summary = { version: 1, ended_at: '2026-01-05T11:00:00Z', gate: 'fail' as const, review: null, note: null }
    const runs = [
      run('new', 'finished', [agent('a', 'done')], 'main', { summary }),
      run('old', 'finished', [agent('a', 'done'), agent('b', 'done')])
    ]
    expect(traceForTerminal(runs, { new: true, old: true }, 'main')).toEqual({ done: 1, total: 1, ok: false })
    expect(traceForTerminal(runs, { old: true }, 'main')).toEqual({ done: 2, total: 2, ok: true })
    expect(traceForTerminal(runs, {}, 'main')).toBeNull()
  })
})

describe('store ve terminal işlemleri', () => {
  const openAgentTerminal = vi.fn(async (request: { terminalId: string }) => ({
    ...request,
    name: 'tm',
    profile: 'shell' as const,
    cwd: '/work/p1',
    projectId: 'p1'
  }))
  const killTerminal = vi.fn(async () => undefined)

  beforeEach(() => {
    vi.useFakeTimers()
    openAgentTerminal.mockClear()
    killTerminal.mockClear()
    ;(globalThis as unknown as { window: unknown }).window = {
      agentdeck: { saveWorkspace: vi.fn(), killTerminal },
      tmBoard: { openAgentTerminal }
    }
    useWorkspaceStore.setState({
      projects: [project([terminal('main', 0), terminal('t2', 1)])],
      activeProjectId: 'p1',
      activeTerminalByProjectId: { p1: 'main' },
      tmRuns: [],
      tmAgentTabByTerminalId: {},
      tmOpenHosts: {},
      tmTraceByRunId: {}
    })
  })

  afterEach(() => {
    vi.runOnlyPendingTimers()
    vi.useRealTimers()
  })

  it('izleme süreci tıklamada bir kez başlar; koşu bitince ana sekmeye dönülür', async () => {
    const active = run('r', 'active', [agent('a', 'running')])
    useWorkspaceStore.getState().setTmRuns([active])
    expect(openAgentTerminal).not.toHaveBeenCalled()

    const viewerId = await openAgentTab('p1', active, active.agents[0])
    expect(await openAgentTab('p1', active, active.agents[0])).toBe(viewerId)
    expect(openAgentTerminal).toHaveBeenCalledTimes(1)
    expect(useWorkspaceStore.getState().activeTerminalByProjectId.p1).toBe(viewerId)
    expect(useWorkspaceStore.getState().tmOpenHosts).toEqual({ main: true })

    useWorkspaceStore.getState().setTmRuns([run('r', 'finished', [agent('a', 'done')])])
    closeRunAgentTabs('r')
    const state = useWorkspaceStore.getState()
    expect(killTerminal).toHaveBeenCalledWith({ terminalId: viewerId })
    expect(state.projects[0].terminals.map((item) => item.id)).toEqual(['main', 't2'])
    expect(state.activeTerminalByProjectId.p1).toBe('main')
    expect(state.tmTraceByRunId).toEqual({ r: true })

    state.clearTmTraces('t2')
    expect(useWorkspaceStore.getState().tmTraceByRunId).toEqual({ r: true })
    state.clearTmTraces('main')
    expect(useWorkspaceStore.getState().tmTraceByRunId).toEqual({})
  })

  it('sıralama ve kapatma gizli izleme terminallerini karıştırmaz', async () => {
    const active = run('r', 'active', [agent('a', 'running')])
    useWorkspaceStore.getState().setTmRuns([active])
    const viewerId = await openAgentTab('p1', active, active.agents[0])
    const store = useWorkspaceStore.getState()
    expect(nextTerminalOrder(store.projects[0].terminals)).toBe(2)

    store.reorderTerminals('p1', 0, 2)
    const terminals = useWorkspaceStore.getState().projects[0].terminals
    expect(terminals.map((item) => item.id)).toEqual(['t2', 'main', viewerId])

    store.setActiveTerminal('p1', 'main')
    store.removeTerminal('p1', 'main')
    expect(useWorkspaceStore.getState().activeTerminalByProjectId.p1).toBe('t2')
  })
})
