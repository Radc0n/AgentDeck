import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, readSync, realpathSync, statSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { TmBoardWatcher } from './tmBoardWatcher'

// Drive filesystem events explicitly so timer and rename behavior is deterministic.
const handles = vi.hoisted(() => new Map<string, {
  listener: (event: string) => void
  close: ReturnType<typeof vi.fn>
}>())
vi.mock('fs', async importOriginal => {
  const actual = await importOriginal<typeof import('fs')>()
  return {
    ...actual,
    readFileSync: vi.fn(actual.readFileSync),
    readdirSync: vi.fn(actual.readdirSync),
    readSync: vi.fn(actual.readSync),
    statSync: vi.fn(actual.statSync),
    watch: vi.fn((path: string, listener: (event: string) => void) => {
      const handle = { listener, close: vi.fn(), on: vi.fn() }
      handles.set(path, handle)
      return handle
    })
  }
})
let watcher: TmBoardWatcher | undefined
let root: string
beforeEach(() => {
  vi.useFakeTimers()
  handles.clear()
  root = realpathSync(mkdtempSync(join(tmpdir(), 'tm-lifecycle-')))
})
afterEach(() => {
  watcher?.stop()
  watcher = undefined
  vi.useRealTimers()
  rmSync(root, { recursive: true, force: true })
})
function fixture(): { runDir: string; registryDir: string; changed: ReturnType<typeof vi.fn> } {
  const runDir = join(root, 'run')
  const registryDir = join(root, 'registry')
  mkdirSync(runDir)
  mkdirSync(registryDir)
  writeFileSync(join(runDir, 'board.json'), JSON.stringify({ units: [{ id: 'U1', agent: 'worker' }], waves: [] }))
  writeFileSync(join(registryDir, 'demo-20261221.json'), JSON.stringify({ version: 1, run_id: 'demo-20261221', title: 'Synthetic', repo: root, run_dir: runDir, started_at: new Date(Date.now() - 60_000).toISOString(), ended_at: null, manager_pid: process.pid, claude_config_dir: root }))
  const changed = vi.fn()
  watcher = new TmBoardWatcher(changed, registryDir)
  watcher.start()
  return { runDir, registryDir, changed }
}
describe('terminal manager watcher lifecycle', () => {
  it('finds changed status files with silent watchers after a safety scan and debounce', () => {
    const f = fixture()
    f.changed.mockClear()
    writeFileSync(join(f.runDir, 'worker.status'), 'worker\tSUCCESS\tDONE\t-\t100\t10\t-\tSynthetic\tbackend=codex:test\tturn=1\n')
    vi.advanceTimersByTime(1999)
    expect(f.changed).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(f.changed).not.toHaveBeenCalled()
    vi.advanceTimersByTime(499)
    expect(f.changed).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(f.changed).toHaveBeenCalledOnce()
    expect(watcher!.getSnapshot().runs[0].agents[0].state).toBe('done')
  })
  it('finds registry updates and removals even when its watcher stays silent', () => {
    const f = fixture()
    const path = join(f.registryDir, 'demo-20261221.json')
    const entry = JSON.parse(readFileSync(path, 'utf8'))
    writeFileSync(path, JSON.stringify({ ...entry, title: 'Updated synthetic title' }))
    vi.advanceTimersByTime(2500)
    expect(watcher!.getSnapshot().runs[0].registry.title).toBe('Updated synthetic title')
    rmSync(path)
    vi.advanceTimersByTime(2000)
    expect(watcher!.getSnapshot().runs).toEqual([])
  })
  it('only scans metadata when unchanged and clears the safety timer on stop', () => {
    const f = fixture()
    vi.clearAllMocks()
    vi.advanceTimersByTime(4000)
    expect(readdirSync).toHaveBeenCalledTimes(4)
    expect(statSync).toHaveBeenCalled()
    expect(readFileSync).not.toHaveBeenCalled()
    expect(readSync).not.toHaveBeenCalled()
    expect(f.changed).not.toHaveBeenCalled()
    watcher!.stop()
    vi.clearAllMocks()
    vi.advanceTimersByTime(10_000)
    expect(readdirSync).not.toHaveBeenCalled()
    expect(statSync).not.toHaveBeenCalled()
    expect(readFileSync).not.toHaveBeenCalled()
    expect(readSync).not.toHaveBeenCalled()
    expect(f.changed).not.toHaveBeenCalled()
  })
  it('does not scan finished runs', () => {
    const f = fixture()
    writeFileSync(join(f.runDir, 'summary.json'), JSON.stringify({ ended_at: new Date().toISOString(), gate: 'pass' }))
    handles.get(f.runDir)!.listener('change')
    vi.advanceTimersByTime(500)
    expect(watcher!.getSnapshot().runs[0].state).toBe('finished')
    vi.clearAllMocks()
    vi.advanceTimersByTime(4000)
    expect(readdirSync).toHaveBeenCalledTimes(2)
    expect(readdirSync).toHaveBeenCalledWith(f.registryDir)
    expect(readdirSync).not.toHaveBeenCalledWith(f.runDir)
    expect(readFileSync).not.toHaveBeenCalled()
    expect(f.changed).not.toHaveBeenCalled()
  })
  it('revives stale runs from new status and turn files on the next five-second tick', () => {
    const f = fixture()
    expect(watcher!.getSnapshot().runs[0].state).toBe('active')
    const oldHandle = handles.get(f.runDir)!
    vi.advanceTimersByTime(31 * 60_000)
    expect(watcher!.getSnapshot().runs[0].state).toBe('stale')
    expect(oldHandle.close).toHaveBeenCalledOnce()
    writeFileSync(join(f.runDir, 'worker.status'), 'worker\tRUNNING\t-\t-\t-\t-\t-\tstarted\tbackend=codex:test\tturn=1\n')
    writeFileSync(join(f.runDir, 'turns.jsonl'), JSON.stringify({ agent: 'worker', turn: 1, event: 'start', at: new Date().toISOString(), pid: process.pid, backend: 'codex', model: 'test', session: '-' }) + '\n')
    vi.advanceTimersByTime(4999)
    expect(watcher!.getSnapshot().runs[0].state).toBe('stale')
    vi.advanceTimersByTime(1)
    expect(watcher!.getSnapshot().runs[0]).toMatchObject({ state: 'active', agents: [{ state: 'running', lost: false, turns: [{ lost: false }] }] })
    expect(handles.get(f.runDir)).not.toBe(oldHandle)
    expect(handles.get(f.runDir)!.close).not.toHaveBeenCalled()
  })
  it('does not publish a new snapshot solely because wall-clock time advanced', () => {
    const f = fixture()
    const snapshot = watcher!.getSnapshot()
    f.changed.mockClear()
    vi.advanceTimersByTime(20_000)
    expect(f.changed).not.toHaveBeenCalled()
    expect(watcher!.getSnapshot()).toBe(snapshot)
  })
  it('keeps directory watchers on child rename events and closes them when the watched path disappears', () => {
    const f = fixture()
    const runHandle = handles.get(f.runDir)!
    const registryHandle = handles.get(f.registryDir)!
    writeFileSync(join(f.runDir, 'new-file'), 'synthetic')
    runHandle.listener('rename')
    registryHandle.listener('rename')
    expect(runHandle.close).not.toHaveBeenCalled()
    expect(registryHandle.close).not.toHaveBeenCalled()
    vi.advanceTimersByTime(500)
    expect(handles.get(f.runDir)).toBe(runHandle)
    expect(handles.get(f.registryDir)).toBe(registryHandle)
    rmSync(f.runDir, { recursive: true })
    runHandle.listener('rename')
    expect(runHandle.close).toHaveBeenCalledOnce()
    vi.advanceTimersByTime(500)
    expect(watcher!.getSnapshot().runs[0].state).toBe('stale')
  })
})
