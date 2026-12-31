import { closeSync, fstatSync, openSync, readSync } from 'fs'
import { homedir } from 'os'
import { sep } from 'path'
import type { TmAgentState, TmAgentStatusLine, TmBackend, TmLastAction, TmRegistryEntry, TmRunState, TmTurnEvent, TmTurnSpan, TmVerdict, TmVerdictValue } from '../shared/tmBoard'

export const TM_AGENT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
export const TM_RUN_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*-[0-9]{8}(-[0-9]+)?$/
export function parseJson(text: string): any {
  try { return JSON.parse(text) } catch { return null }
}
const integer = (value: string): number | null => /^\d+$/.test(value) ? Number(value) : null
export function parseStatus(text: string, name: string): TmAgentStatusLine | null {
  if (!/\n$/.test(text)) return null
  const fields = text.replace(/\r?\n$/, '').split('\t')
  if (fields.length < 8) return null
  let backend: TmBackend | null = null
  let model: string | null = null
  let turn: number | null = null
  while (fields.length > 7) {
    const last = fields[fields.length - 1]
    if (last.startsWith('turn=')) { turn = integer(last.slice(5)); fields.pop() }
    else if (last.startsWith('backend=')) {
      const [b, ...m] = last.slice(8).split(':')
      backend = ['claude', 'codex', 'agy', '-'].includes(b) ? b as TmBackend : null
      model = m.join(':') || null
      fields.pop()
    } else break
  }
  return { name, status: fields[1], result: fields[2], session: fields[3], ctx: integer(fields[4]), secs: integer(fields[5]), note: fields[6], head: fields.slice(7).join('\t'), backend, model, turn }
}
export function parseTurns(text: string): TmTurnEvent[] {
  return text.split('\n').slice(0, -1).map(parseJson).filter((e): e is TmTurnEvent => !!e && typeof e.agent === 'string' && TM_AGENT_PATTERN.test(e.agent) && Number.isInteger(e.turn) && e.turn > 0 && ['start', 'end'].includes(e.event) && Number.isFinite(Date.parse(e.at)))
}
export function turnSpans(events: TmTurnEvent[], runningTurn: number | null): TmTurnSpan[] {
  const pairs = new Map<number, { start?: TmTurnEvent; end?: TmTurnEvent }>()
  for (const event of events) {
    const pair = pairs.get(event.turn) ?? {}
    pair[event.event] = event
    pairs.set(event.turn, pair)
  }
  const inferredStart = (end: TmTurnEvent | undefined): string | null => {
    if (!end || typeof end.secs !== 'number' || !Number.isFinite(end.secs)) return null
    const date = new Date(Date.parse(end.at) - end.secs * 1000)
    return Number.isFinite(date.getTime()) ? date.toISOString() : null
  }
  return [...pairs].sort(([a], [b]) => a - b).map(([turn, { start, end }]) => {
    const latest = end ?? start!
    return { turn, startedAt: start?.at ?? inferredStart(end), endedAt: end?.at ?? null, lost: !end && runningTurn !== turn, backend: latest.backend ?? '-', model: latest.model ?? '-', session: latest.session ?? '-', status: end?.status ?? null, result: end?.result ?? null, ctx: end?.ctx ?? null, secs: end?.secs ?? null }
  })
}
export function effectiveVerdict(verdict: TmVerdict | null, turn: number): TmVerdictValue {
  return verdict && verdict.turn >= turn ? verdict.verdict : 'none'
}
export function agentState(status: TmAgentStatusLine | null, lost: boolean): TmAgentState {
  if (!status) return 'queued'
  if (status.status === 'RUNNING') return lost ? 'failed' : 'running'
  if (status.status !== 'SUCCESS') return 'failed'
  return status.result === 'DONE' ? 'done' : status.result === 'BLOCKED' ? 'blocked' : 'partial'
}
export function processAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try { process.kill(pid, 0); return true } catch (error) { return (error as NodeJS.ErrnoException).code !== 'ESRCH' }
}
export function runState(registry: TmRegistryEntry, summaryExists: boolean, activity: number | null, running: boolean, now: number, alive = processAlive): TmRunState {
  if (registry.ended_at != null || summaryExists) return 'finished'
  if (activity === null || (registry.manager_pid != null && !alive(registry.manager_pid)) || (now - activity > 30 * 60_000 && !running)) return 'stale'
  return 'active'
}
export function readTail(path: string): { text: string; at: string } | null {
  let fd: number | undefined
  try {
    fd = openSync(path, 'r')
    const stat = fstatSync(fd)
    const offset = Math.max(0, stat.size - 16384)
    const bytes = Buffer.alloc(Math.min(stat.size, 16384))
    const count = readSync(fd, bytes, 0, bytes.length, offset)
    let text = bytes.subarray(0, count).toString('utf8')
    if (offset > 0) text = text.slice(text.indexOf('\n') + 1 || text.length)
    return { text, at: stat.mtime.toISOString() }
  } catch { return null } finally { if (fd !== undefined) { try { closeSync(fd) } catch { /* Already closed. */ } } }
}
const firstLine = (text: string): string => text.split(/\r?\n/)[0].replace(/\s+/g, ' ').trim()
function shortPath(value: string, repo: string): string {
  return value.startsWith(repo + sep) ? value.slice(repo.length + 1) : value.startsWith(homedir() + sep) ? '~/' + value.slice(homedir().length + 1) : value
}
function action(tool: string | null, arg: string, at: string | null, source: TmLastAction['source']): TmLastAction {
  const text = firstLine(tool ? `${tool} ${arg}` : arg)
  return { kind: tool ? 'tool' : 'text', tool, text: text.length > 80 ? text.slice(0, 79) + '…' : text, at, source }
}
export function extractClaude(text: string, repo: string): TmLastAction | null {
  try {
    for (const line of text.split('\n').reverse()) {
      const e = parseJson(line)
      if (e?.type !== 'assistant' || e.isSidechain === true || !Array.isArray(e.message?.content)) continue
      for (const block of [...e.message.content].reverse()) {
        if (block?.type === 'text' && typeof block.text === 'string' && block.text.trim()) return action(null, block.text, typeof e.timestamp === 'string' ? e.timestamp : null, 'claude-transcript')
        if (block?.type !== 'tool_use' || typeof block.name !== 'string') continue
        const input = block.input ?? {}
        const keys: Record<string, string[]> = { Bash: ['command'], Read: ['file_path'], Edit: ['file_path'], Write: ['file_path'], Agent: ['description'], Skill: ['skill'], WebSearch: ['query'], ToolSearch: ['query'], TaskStop: ['task_id'], AskUserQuestion: [], Grep: ['pattern'], Glob: ['pattern'], NotebookEdit: ['notebook_path'], WebFetch: ['url'] }
        const key = (keys[block.name] ?? ['file_path', 'notebook_path', 'path', 'command', 'pattern', 'query', 'url', 'description', 'skill']).find(k => typeof input[k] === 'string')
        const arg = key ? (['file_path', 'notebook_path', 'path'].includes(key) ? shortPath(input[key], repo) : input[key]) : ''
        return action(block.name, arg, typeof e.timestamp === 'string' ? e.timestamp : null, 'claude-transcript')
      }
    }
  } catch { return null }
  return null
}
export function extractCodex(text: string, repo: string, at: string): TmLastAction | null {
  try {
    for (const line of text.split('\n').reverse()) {
      const e = parseJson(line)
      if (!['item.started', 'item.completed'].includes(e?.type)) continue
      const item = e.item
      if (!item) continue
      if (item.type === 'agent_message' && typeof item.text === 'string' && item.text.trim()) return action(null, item.text, at, 'codex-log')
      if (item.type === 'command_execution' && typeof item.command === 'string') {
        const match = item.command.match(/^\/bin\/(?:ba|z)?sh -lc (['"])(.*)\1$/s)
        return action('Bash', match ? match[2].replace(/\\"/g, '"') : item.command, at, 'codex-log')
      }
      if (item.type === 'file_change' && typeof item.changes?.[0]?.path === 'string') return action('Edit', shortPath(item.changes[0].path, repo) + (item.changes.length > 1 ? ` +${item.changes.length - 1}` : ''), at, 'codex-log')
      if (item.type === 'mcp_tool_call' && typeof item.server === 'string' && typeof item.tool === 'string') return action(`${item.server}/${item.tool}`, '', at, 'codex-log')
      if (item.type === 'web_search' && typeof item.query === 'string') return action('WebSearch', item.query, at, 'codex-log')
    }
  } catch { return null }
  return null
}
