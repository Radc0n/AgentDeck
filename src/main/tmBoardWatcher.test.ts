import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { TmBoardWatcher } from './tmBoardWatcher'

const roots: string[] = []
const watchers: TmBoardWatcher[] = []
afterEach(() => {
  for (const watcher of watchers.splice(0)) watcher.stop()
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
  vi.useRealTimers()
})
function fixture(): { root: string; registryDir: string; runDir: string; write: (name: string, value: unknown) => void; watcher: TmBoardWatcher; changed: ReturnType<typeof vi.fn> } {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'tm-board-'))); roots.push(root)
  const registryDir = join(root, 'registry'); mkdirSync(registryDir)
  const runDir = join(root, 'run'); mkdirSync(runDir)
  const write = (name: string, value: unknown): void => writeFileSync(join(runDir, name), typeof value === 'string' ? value : JSON.stringify(value))
  write('board.json', { units: [{ id: 'U1', agent: 'worker', model: 'codex:test' }, { id: 'U2', agent: 'queued' }], waves: [] })
  writeFileSync(join(registryDir, 'demo-20261221.json'), JSON.stringify({ version: 1, run_id: 'demo-20261221', title: 'Synthetic run', repo: root, run_dir: runDir, started_at: new Date().toISOString(), ended_at: null, manager_pid: process.pid, claude_config_dir: join(root, 'claude') }))
  const changed = vi.fn()
  const watcher = new TmBoardWatcher(changed, registryDir); watchers.push(watcher)
  return { root, registryDir, runDir, write, watcher, changed }
}
const status = (turn: number, state = 'SUCCESS'): string => `worker\t${state}\tDONE\t-\t100\t10\ttree-unchanged\tHead\tbackend=codex:test\tturn=${turn}\n`

describe('terminal manager snapshot reader', () => {
  it('assembles board order, declared waves, spans, verdicts, summary stats and last actions', () => {
    const f = fixture()
    f.write('worker.status', status(1))
    f.write('extra.status', status(1))
    f.write('worker.1.log', JSON.stringify({ type: 'item.completed', item: { type: 'command_execution', command: 'echo synthetic' } }) + '\n')
    f.write('worker.verdict', { verdict: 'ok', turn: 1, at: new Date().toISOString(), reason: '' })
    f.write('turns.jsonl', JSON.stringify({ agent: 'worker', turn: 1, event: 'end', at: new Date().toISOString(), secs: 10, ctx: 100, backend: 'codex', model: 'test', session: '-' }) + '\n')
    f.watcher.start()
    const run = f.watcher.getSnapshot().runs[0]
    expect(run.agents.map(a => a.name)).toEqual(['worker', 'queued', 'extra'])
    expect(run.board?.waves).toEqual([])
    expect(run.agents[0]).toMatchObject({ state: 'done', verdict: 'ok', treeUnchanged: true, lastAction: { text: 'Bash echo synthetic' } })
    expect(run.stats).toMatchObject({ agents: 3, byState: { done: 2, queued: 1 }, turns: 1, verdictOk: 1, agentSecs: 20 })
    expect(run.lastActivityAt).not.toBeNull()
    expect(run.state).toBe('active')
  })
  it('retains status on partial writes and last action on oversized output; expires verdicts', () => {
    const f = fixture()
    f.write('worker.status', status(1))
    f.write('worker.1.log', JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: 'Synthetic progress' } }) + '\n')
    f.write('worker.verdict', { verdict: 'ok', turn: 1 })
    f.watcher.start()
    f.write('worker.status', 'worker\tRUN')
    f.write('worker.1.log', 'x'.repeat(20000))
    expect(f.watcher.resolveRun('demo-20261221')?.agents[0]).toMatchObject({ state: 'done', lastAction: { text: 'Synthetic progress' } })
    f.write('worker.status', status(2))
    expect(f.watcher.resolveRun('demo-20261221')?.agents[0]).toMatchObject({ verdict: 'none', lastAction: null })
  })
  it('marks running agents lost when the run finishes and detects log-turn verdict staleness', () => {
    const f = fixture()
    f.write('worker.status', status(1, 'RUNNING'))
    f.write('summary.json', { ended_at: new Date().toISOString(), gate: 'pass', review: 'Synthetic review' })
    f.write('queued.2.log', '')
    f.write('queued.verdict', { verdict: 'ok', turn: 1 })
    f.watcher.start()
    expect(f.watcher.getSnapshot().runs[0]).toMatchObject({ state: 'finished', agents: [{ state: 'failed', lost: true }, { state: 'queued', verdict: 'none' }] })
  })
  it('ignores malformed registry/board/turn data and drops deleted registry entries', () => {
    const f = fixture()
    writeFileSync(join(f.registryDir, 'mismatch.json'), readFileSync(join(f.registryDir, 'demo-20261221.json')))
    writeFileSync(join(f.registryDir, 'garbage.json'), '{')
    f.write('board.json', { units: [{ id: 'bad', agent: '../bad' }, { id: 'ok', agent: 'worker', model: 42 }] })
    f.write('turns.jsonl', '{"event":"start"}\ngarbage\n')
    f.watcher.start()
    expect(f.watcher.getSnapshot().runs).toHaveLength(1)
    expect(f.watcher.getSnapshot().runs[0].agents).toHaveLength(1)
    rmSync(join(f.registryDir, 'demo-20261221.json'))
    expect(f.watcher.resolveRun('demo-20261221')).toBeUndefined()
  })
  it('filters garbage board fields and preserves only contract values', () => {
    const f = fixture()
    const garbage = { unexpected: 'object' }
    f.write('board.json', {
      version: garbage, title: garbage, goal: garbage,
      units: [
        { id: 'U1', agent: 'worker', title: garbage, model: garbage, effort: garbage, mode: garbage, isolation: garbage, size: garbage, risk: garbage, deps: ['U2', garbage], extra: garbage },
        { id: 'U2', agent: 'queued', title: 'Valid', model: 'opus', effort: 'high', mode: 'ro', isolation: 'worktree', size: 'S', risk: 'low' },
        { id: 'U3', agent: 'other', effort: 'invalid', mode: 'invalid', isolation: 'invalid', size: 'invalid', risk: 'invalid' }
      ],
      waves: [{ id: 'W1', label: garbage, units: ['U1', garbage] }, { id: garbage, label: 'Invalid id' }]
    })
    f.watcher.start()
    const board = f.watcher.getSnapshot().runs[0].board!
    expect(board).toMatchObject({ version: 1, title: '', goal: '', waves: [{ id: 'W1', label: '', units: ['U1'] }] })
    expect(board.units[0]).toEqual({ id: 'U1', agent: 'worker', title: undefined, model: undefined, effort: null, mode: undefined, isolation: undefined, size: undefined, risk: undefined, deps: ['U2'] })
    expect(board.units[1]).toMatchObject({ title: 'Valid', model: 'opus', effort: 'high', mode: 'ro', isolation: 'worktree', size: 'S', risk: 'low' })
    expect(board.units[2]).toMatchObject({ effort: null, mode: undefined, isolation: undefined, size: undefined, risk: undefined })
  })
  it('canonicalizes registry repo and run directory aliases before exposing them', () => {
    const f = fixture()
    const alias = join(f.root, 'alias')
    symlinkSync(f.root, alias, process.platform === 'win32' ? 'junction' : 'dir')
    const registryPath = join(f.registryDir, 'demo-20261221.json')
    const registry = JSON.parse(readFileSync(registryPath, 'utf8'))
    writeFileSync(registryPath, JSON.stringify({ ...registry, repo: alias, run_dir: join(alias, 'run') }))
    f.write('worker.status', status(1))
    f.watcher.start()
    const run = f.watcher.getSnapshot().runs[0]
    expect(run.registry).toMatchObject({ repo: realpathSync(f.root), run_dir: realpathSync(f.runDir) })
    expect(run.agents[0]).toMatchObject({ name: 'worker', state: 'done' })
  })
  it('discovers the newest matching Claude transcript and extracts its tail', () => {
    const f = fixture()
    const projectRoot = join(f.root, 'claude', 'projects')
    for (const project of ['old', 'new']) {
      mkdirSync(join(projectRoot, project), { recursive: true })
      writeFileSync(join(projectRoot, project, 'session.jsonl'), JSON.stringify({ type: 'assistant', timestamp: new Date().toISOString(), message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: join(f.root, project + '.ts') } }] } }) + '\n')
    }
    utimesSync(join(projectRoot, 'old', 'session.jsonl'), new Date(0), new Date(0))
    f.write('worker.status', 'worker\tRUNNING\t-\tsession\t-\t-\t-\tstarted\tbackend=claude:opus\tturn=1\n')
    f.watcher.start()
    expect(f.watcher.getSnapshot().runs[0].agents[0].lastAction).toMatchObject({ text: 'Read new.ts', source: 'claude-transcript' })
  })
  it('debounces filesystem changes and publishes the resulting snapshot', async () => {
    const f = fixture()
    f.watcher.start()
    f.changed.mockClear()
    f.write('worker.status', status(1))
    await vi.waitFor(() => expect(f.changed).toHaveBeenCalledTimes(1), {
      timeout: 5000,
      interval: 25
    })
    expect(f.watcher.getSnapshot().runs[0].agents[0].state).toBe('done')
  }, 10_000)
  it('creates nothing when the registry is absent and discovers it through the safety scan', () => {
    vi.useFakeTimers()
    const root = mkdtempSync(join(tmpdir(), 'tm-missing-')); roots.push(root)
    const registryDir = join(root, 'not-created')
    const watcher = new TmBoardWatcher(vi.fn(), registryDir); watchers.push(watcher)
    watcher.start()
    expect(watcher.getSnapshot().runs).toEqual([])
    expect(() => readFileSync(registryDir)).toThrow()
    mkdirSync(registryDir)
    writeFileSync(join(registryDir, 'demo-20261221.json'), JSON.stringify({ version: 1, run_id: 'demo-20261221', title: 'Synthetic', repo: root, run_dir: join(root, 'missing-run'), started_at: new Date().toISOString(), ended_at: null, claude_config_dir: root }))
    vi.advanceTimersByTime(2499)
    expect(watcher.getSnapshot().runs).toEqual([])
    vi.advanceTimersByTime(1)
    expect(watcher.getSnapshot().runs[0].state).toBe('stale')
  })
})
