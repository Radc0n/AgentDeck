import { watch, existsSync, readdirSync, readFileSync, realpathSync, statSync, type FSWatcher } from 'fs'
import { homedir } from 'os'
import { isAbsolute, join, resolve, sep } from 'path'
import type { TmAgentStatusLine, TmAgentView, TmBoardFile, TmBoardUnit, TmLastAction, TmRegistryEntry, TmRunSummary, TmRunsSnapshot, TmRunView, TmTurnEvent, TmVerdict } from '../shared/tmBoard'
import { agentState, effectiveVerdict, extractClaude, extractCodex, parseJson, parseStatus, parseTurns, processAlive, readTail, runState, TM_AGENT_PATTERN, TM_RUN_PATTERN, turnSpans } from './tmParsing'

interface CachedFile { signature: string; text: string }
interface RunFiles { files: Map<string, CachedFile>; activity: number | null; events: TmTurnEvent[]; names: string[] }
function directory(path: string): string[] {
  try { return readdirSync(path) } catch { return [] }
}
function signature(path: string): string | null {
  try { const s = statSync(path); return s.isFile() ? `${s.mtimeMs}:${s.size}` : null } catch { return null }
}
function directorySignature(path: string): string | null {
  try {
    const entries = readdirSync(path).sort().map(name => {
      try {
        const stat = statSync(join(path, name))
        return [name, stat.mtimeMs, stat.size]
      } catch {
        return [name, null, null]
      }
    })
    return JSON.stringify(entries)
  } catch {
    return null
  }
}
function validRegistry(value: any, name: string): value is TmRegistryEntry {
  return value && typeof value.run_id === 'string' && value.run_id.length <= 64 && TM_RUN_PATTERN.test(value.run_id) && name === `${value.run_id}.json` && typeof value.repo === 'string' && isAbsolute(value.repo) && typeof value.run_dir === 'string' && isAbsolute(value.run_dir) && typeof value.claude_config_dir === 'string' && isAbsolute(value.claude_config_dir) && Number.isFinite(Date.parse(value.started_at))
}
function boardFile(value: any): TmBoardFile | null {
  if (!value || !Array.isArray(value.units)) return null
  const enumValue = <T extends string>(value: unknown, allowed: readonly T[]): T | undefined =>
    typeof value === 'string' && allowed.includes(value as T) ? value as T : undefined
  const units: TmBoardUnit[] = value.units
    .filter((u: any) => u && typeof u.id === 'string' && typeof u.agent === 'string' && TM_AGENT_PATTERN.test(u.agent))
    .map((u: any) => ({
      id: u.id,
      agent: u.agent,
      title: typeof u.title === 'string' ? u.title : undefined,
      model: typeof u.model === 'string' ? u.model : undefined,
      effort: enumValue(u.effort, ['low', 'medium', 'high', 'xhigh', 'max'] as const) ?? null,
      mode: enumValue(u.mode, ['rw', 'ro'] as const),
      isolation: enumValue(u.isolation, ['shared', 'worktree'] as const),
      size: enumValue(u.size, ['S', 'M', 'L'] as const),
      risk: enumValue(u.risk, ['low', 'med', 'high'] as const),
      deps: Array.isArray(u.deps) ? u.deps.filter((d: unknown) => typeof d === 'string') : []
    }))
  const waves = (Array.isArray(value.waves) ? value.waves : [])
    .filter((w: any) => w && typeof w.id === 'string')
    .map((w: any) => ({
      id: w.id,
      label: typeof w.label === 'string' ? w.label : '',
      units: Array.isArray(w.units) ? w.units.filter((id: unknown) => typeof id === 'string') : []
    }))
  return {
    version: typeof value.version === 'number' ? value.version : 1,
    title: typeof value.title === 'string' ? value.title : '',
    goal: typeof value.goal === 'string' ? value.goal : '',
    units,
    waves
  }
}
export class TmBoardWatcher {
  private registryDir: string
  private watchers = new Map<string, FSWatcher>()
  private directorySignatures = new Map<string, string | null>()
  private registryFiles = new Map<string, CachedFile>()
  private registryEntries = new Map<string, { signature: string; entry: TmRegistryEntry }>()
  private runs = new Map<string, RunFiles>()
  private dirty = new Set<string>()
  private registryDirty = true
  private transcripts = new Map<string, string>()
  private tailCache = new Map<string, { signature: string; action: TmLastAction | null }>()
  private sourceDirty = new Set<string>()
  private actions = new Map<string, TmLastAction>()
  private statuses = new Map<string, TmAgentStatusLine>()
  private debounce: ReturnType<typeof setTimeout> | undefined
  private scanTimer: ReturnType<typeof setInterval> | undefined
  private timer: ReturnType<typeof setInterval> | undefined
  private snapshot: TmRunsSnapshot = { runs: [], generatedAt: new Date().toISOString() }
  private serialized = ''
  private stopped = true
  constructor(private changed: (snapshot: TmRunsSnapshot) => void, registryDir = process.env.TM_REGISTRY_DIR || join(homedir(), '.terminal_manager', 'runs')) { this.registryDir = registryDir }
  start(): void {
    if (!this.stopped) return
    this.stopped = false
    this.refresh()
    this.scanTimer = setInterval(() => this.scanDirectories(), 2000)
    this.timer = setInterval(() => {
      if (!this.watchers.has(this.registryDir)) this.registryDirty = true
      // Stale runs have no watcher; rescan their metadata so new activity can revive them.
      for (const run of this.snapshot.runs) {
        if (run.state === 'stale') this.dirty.add(run.registry.run_dir)
      }
      if (!this.debounce) this.refresh()
    }, 5000)
  }
  stop(): void {
    this.stopped = true
    clearInterval(this.timer)
    clearInterval(this.scanTimer)
    clearTimeout(this.debounce)
    for (const watcher of this.watchers.values()) watcher.close()
    this.watchers.clear()
  }
  getSnapshot(): TmRunsSnapshot { return this.snapshot }
  resolveRun(runId: string): TmRunView | undefined {
    this.registryDirty = true
    for (const path of this.runs.keys()) this.dirty.add(path)
    this.refresh()
    return this.snapshot.runs.find(run => run.runId === runId)
  }
  private scanDirectories(): void {
    if (this.stopped) return
    const paths = new Set([
      this.registryDir,
      ...this.snapshot.runs.filter(run => run.state === 'active').map(run => run.registry.run_dir)
    ])
    let changed = false
    for (const path of paths) {
      const next = directorySignature(path)
      if (this.directorySignatures.has(path) && this.directorySignatures.get(path) !== next) {
        if (path === this.registryDir) this.registryDirty = true
        else this.dirty.add(path)
        changed = true
      }
      this.directorySignatures.set(path, next)
    }
    for (const path of this.directorySignatures.keys()) {
      if (!paths.has(path)) this.directorySignatures.delete(path)
    }
    if (changed) this.schedule()
  }
  private schedule(): void {
    clearTimeout(this.debounce)
    this.debounce = setTimeout(() => { this.debounce = undefined; this.refresh() }, 500)
  }
  private ensureWatch(path: string, onChange: () => void): void {
    if (this.watchers.has(path)) return
    try {
      const watcher = watch(path, (event) => {
        if (event === 'rename' && !existsSync(path)) { watcher.close(); this.watchers.delete(path) }
        onChange()
        this.schedule()
      })
      watcher.on('error', () => { watcher.close(); this.watchers.delete(path) })
      this.watchers.set(path, watcher)
    } catch { /* Missing directories are retried without creating them. */ }
  }
  private cachedRead(path: string, cache: Map<string, CachedFile>, key: string): void {
    const sig = signature(path)
    if (!sig) { cache.delete(key); return }
    if (cache.get(key)?.signature === sig) return
    try { cache.set(key, { signature: sig, text: readFileSync(path, 'utf8') }) } catch { cache.delete(key) }
  }
  private loadRun(path: string): RunFiles {
    const previous = this.runs.get(path)
    if (previous && !this.dirty.has(path)) return previous
    this.directorySignatures.set(path, directorySignature(path))
    for (const source of this.tailCache.keys()) if (source.startsWith(path + sep)) this.sourceDirty.add(source)
    const files = previous?.files ?? new Map<string, CachedFile>()
    const names = directory(path)
    let activity: number | null = null
    for (const name of names) {
      try {
        const stat = statSync(join(path, name))
        if (!stat.isFile()) continue
        activity = Math.max(activity ?? 0, stat.mtimeMs)
        if (name === 'board.json' || name === 'summary.json' || name === 'turns.jsonl' || /\.(status|verdict)$/.test(name)) this.cachedRead(join(path, name), files, name)
      } catch { /* A writer may replace a file during a directory event. */ }
    }
    for (const name of files.keys()) if (!names.includes(name)) files.delete(name)
    const result = { files, activity, events: parseTurns(files.get('turns.jsonl')?.text ?? ''), names }
    this.runs.set(path, result)
    this.dirty.delete(path)
    return result
  }
  private lastAction(registry: TmRegistryEntry, agent: TmAgentView, active: boolean, wanted: Set<string>, initial = false): TmLastAction | null {
    const status = agent.status
    if (!status || agent.backend === 'agy') return null
    const key = `${registry.run_id}/${agent.name}/${status.turn ?? 0}`
    if (!active && !initial) return this.actions.get(key) ?? null
    let path: string | undefined
    if (agent.backend === 'codex' && status.turn != null) {
      const name = `${agent.name}.${status.turn}.log`
      if (this.runs.get(registry.run_dir)?.names.includes(name)) path = join(registry.run_dir, name)
    }
    if (agent.backend === 'claude' && /^[A-Za-z0-9_-]+$/.test(status.session) && status.session !== '-') {
      const sessionKey = `${registry.claude_config_dir}/${status.session}`
      path = this.transcripts.get(sessionKey)
      if (!path) {
        const root = join(registry.claude_config_dir, 'projects')
        let newest = -1
        for (const project of directory(root)) {
          const candidate = join(root, project, `${status.session}.jsonl`)
          try { const stat = statSync(candidate); if (stat.isFile() && stat.mtimeMs > newest) { path = candidate; newest = stat.mtimeMs } } catch { /* Not this project. */ }
        }
        if (path) this.transcripts.set(sessionKey, path)
      }
    }
    if (path) {
      if (active) { wanted.add(path); const source = path; this.ensureWatch(path, () => { this.sourceDirty.add(source) }) }
      if (initial) this.sourceDirty.add(path)
      const cached = this.tailCache.get(path)
      if (cached && !this.sourceDirty.delete(path)) {
        if (cached.action && !this.actions.has(key)) this.actions.set(key, cached.action)
        return this.actions.get(key) ?? null
      }
      const sig = signature(path)
      if (sig && sig !== cached?.signature) {
        const tail = readTail(path)
        const value = tail ? (agent.backend === 'claude' ? extractClaude(tail.text, registry.repo) : extractCodex(tail.text, registry.repo, tail.at)) : null
        this.tailCache.set(path, { signature: sig, action: value })
        const old = this.actions.get(key)
        if (value && (!old || !old.at || !value.at || Date.parse(value.at) >= Date.parse(old.at))) this.actions.set(key, value)
      } else if (cached?.action && !this.actions.has(key)) this.actions.set(key, cached.action)
    }
    return this.actions.get(key) ?? null
  }
  private refresh(): void {
    if (this.stopped) return
    this.ensureWatch(this.registryDir, () => { this.registryDirty = true; for (const path of this.runs.keys()) this.dirty.add(path) })
    if (this.registryDirty) {
      this.directorySignatures.set(this.registryDir, directorySignature(this.registryDir))
      const names = directory(this.registryDir).filter(n => n.endsWith('.json'))
      for (const name of names) this.cachedRead(join(this.registryDir, name), this.registryFiles, name)
      for (const name of this.registryFiles.keys()) if (!names.includes(name)) this.registryFiles.delete(name)
      this.registryDirty = false
    }
    const now = Date.now()
    const wanted = new Set([this.registryDir])
    const present = new Set<string>()
    const views: TmRunView[] = []
    for (const [name, file] of this.registryFiles) {
      let registry = this.registryEntries.get(name)?.signature === file.signature
        ? this.registryEntries.get(name)!.entry : undefined
      if (!registry) {
        const raw = parseJson(file.text)
        if (!validRegistry(raw, name)) continue
        const canonical = (path: string): string => {
          try { return realpathSync(path) } catch { return resolve(path) }
        }
        registry = { ...raw, repo: canonical(raw.repo), run_dir: canonical(raw.run_dir) }
        this.registryEntries.set(name, { signature: file.signature, entry: registry })
      }
      if (registry.ended_at != null && now - Date.parse(registry.started_at) > 14 * 86400_000) continue
      present.add(registry.run_dir)
      const data = this.loadRun(registry.run_dir)
      const json = (name: string): any => parseJson(data.files.get(name)?.text ?? '')
      const board = boardFile(json('board.json'))
      const rawSummary = json('summary.json')
      const summary: TmRunSummary | null = rawSummary && typeof rawSummary.ended_at === 'string' ? { version: rawSummary.version ?? 1, ended_at: rawSummary.ended_at, gate: ['pass', 'fail'].includes(rawSummary.gate) ? rawSummary.gate : null, review: typeof rawSummary.review === 'string' ? rawSummary.review : null, note: typeof rawSummary.note === 'string' ? rawSummary.note : null } : null
      const names = [...new Set(board?.units.map(u => u.agent) ?? [])]
      const extras = [...data.files.keys()].filter(n => n.endsWith('.status')).map(n => n.slice(0, -7)).filter(n => TM_AGENT_PATTERN.test(n) && !names.includes(n)).sort()
      names.push(...extras)
      const agents: TmAgentView[] = names.map(name => {
        const statusKey = `${registry.run_id}/${name}`
        const raw = data.files.get(`${name}.status`)
        const parsed = raw ? parseStatus(raw.text, name) : null
        if (parsed) this.statuses.set(statusKey, parsed)
        if (!raw) this.statuses.delete(statusKey)
        const status = parsed ?? this.statuses.get(statusKey) ?? null
        const events = data.events.filter(e => e.agent === name)
        const start = events.filter(e => e.event === 'start' && e.turn === status?.turn).at(-1)
        const lost = status?.status === 'RUNNING' && start?.pid != null && !processAlive(start.pid)
        const units = board?.units.filter(u => u.agent === name) ?? []
        const spec = units[0]?.model ?? ''
        const backend = status?.backend ?? (spec.startsWith('codex:') || spec.startsWith('gpt-') ? 'codex' : spec.startsWith('agy:') || spec.startsWith('gemini-') ? 'agy' : spec ? 'claude' : null)
        const v = json(`${name}.verdict`)
        const verdictInfo: TmVerdict | null = v && ['ok', 'reject'].includes(v.verdict) && Number.isInteger(v.turn) ? { version: v.version ?? 1, verdict: v.verdict, turn: v.turn, at: typeof v.at === 'string' ? v.at : '', reason: typeof v.reason === 'string' ? v.reason : '' } : null
        const latestTurn = status?.turn ?? Math.max(0, ...events.map(e => e.turn), ...directoryLogTurns(data, name))
        return { name, unitIds: units.map(u => u.id), state: agentState(status, lost), lost, treeUnchanged: status?.note.includes('tree-unchanged') ?? false, status, verdict: effectiveVerdict(verdictInfo, latestTurn), verdictInfo, turns: turnSpans(events, status?.status === 'RUNNING' && !lost ? status.turn : null), lastAction: null, backend, model: status?.model ?? (spec.includes(':') ? spec.slice(spec.indexOf(':') + 1) : spec || null) }
      })
      const state = runState(registry, data.files.has('summary.json'), data.activity, agents.some(a => a.state === 'running'), now)
      for (const agent of agents) {
        if (state !== 'active' && agent.status?.status === 'RUNNING') { agent.lost = true; agent.state = 'failed'; agent.turns = turnSpans(data.events.filter(e => e.agent === agent.name), null) }
        agent.lastAction = this.lastAction(registry, agent, state === 'active', wanted, state !== 'active' && !this.snapshot.runs.some(r => r.runId === registry.run_id && r.state !== 'active'))
      }
      if (state === 'active') { wanted.add(registry.run_dir); this.ensureWatch(registry.run_dir, () => { this.dirty.add(registry.run_dir) }) }
      const byState = { queued: 0, running: 0, done: 0, partial: 0, blocked: 0, failed: 0 }
      for (const a of agents) byState[a.state]++
      views.push({ runId: registry.run_id, state, registry, board, agents, summary, lastActivityAt: data.activity === null ? null : new Date(data.activity).toISOString(), stats: { agents: agents.length, byState, verdictOk: agents.filter(a => a.verdict === 'ok').length, verdictReject: agents.filter(a => a.verdict === 'reject').length, turns: data.events.length ? agents.reduce((sum, a) => sum + a.turns.length, 0) : agents.reduce((sum, a) => sum + (a.status?.turn ?? 0), 0), agentSecs: agents.reduce((sum, a) => sum + (a.turns.length ? a.turns.reduce((n, t) => n + (t.secs ?? 0), 0) : a.status?.secs ?? 0), 0), wallSecs: Math.max(0, Math.floor(((Date.parse(registry.ended_at ?? summary?.ended_at ?? '') || data.activity || Date.parse(registry.started_at)) - Date.parse(registry.started_at)) / 1000)) } })
    }
    for (const [path, watcher] of this.watchers) if (!wanted.has(path)) { watcher.close(); this.watchers.delete(path) }
    for (const path of this.runs.keys()) if (!present.has(path)) this.runs.delete(path)
    for (const name of this.registryEntries.keys()) if (!this.registryFiles.has(name)) this.registryEntries.delete(name)
    views.sort((a, b) => Date.parse(b.registry.started_at) - Date.parse(a.registry.started_at))
    const serialized = JSON.stringify(views)
    if (serialized !== this.serialized) { this.serialized = serialized; this.snapshot = { runs: views, generatedAt: new Date(now).toISOString() }; this.changed(this.snapshot) }
  }
}
function directoryLogTurns(data: RunFiles, name: string): number[] {
  return data.names.filter(n => n.startsWith(name + '.') && n.endsWith('.log') && /^\d+$/.test(n.slice(name.length + 1, -4))).map(n => Number(n.slice(name.length + 1, -4)))
}
