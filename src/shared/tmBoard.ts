/**
 * terminal_manager read-only board: shared types between main, preload and renderer.
 * File-format spec: ~/.claude/skills/terminal_manager/references/board-contract.md (v1).
 *
 * Naming: interfaces that mirror files on disk keep the files' snake_case keys; view-model
 * interfaces built by main use camelCase.
 *
 * SECURITY: the renderer never sends file paths or shell commands over these channels. It sends
 * only ids (runId, agent name, projectId, its own terminal UUID). Main validates them and resolves
 * every path and command from the registry entry it read itself.
 */
import type { TerminalProfile } from './types'

// ---------------------------------------------------------------- enums

/** ISO 8601 timestamp string with offset (e.g. "2026-12-21T14:45:46+03:00" or "...Z"). */
export type TmIsoTime = string

/** Backend part of a run_agent MODEL spec; "-" when unknown (prompt-unreadable FAIL). */
export type TmBackend = 'claude' | 'codex' | 'agy' | '-'

/** Raw status column of `<agent>.status` as written by run_agent.py. */
export type TmRawStatus =
  | 'RUNNING'
  | 'SUCCESS'
  | 'FAIL'
  | 'TIMEOUT'
  | 'QUOTA'
  | 'DENIED'
  | 'TAMPER'
  | 'STOPPED'

/** Raw result column of `<agent>.status`; "-" means no RESULT line (always "-" while RUNNING). */
export type TmRawResult = 'DONE' | 'PARTIAL' | 'BLOCKED' | '-'

/** Effort level as accepted by run_agent.py `--effort`. */
export type TmEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'

/** Run lifecycle state derived by main (contract section 9). */
export type TmRunState = 'active' | 'finished' | 'stale'

/** Derived agent state for the UI (contract section 10). */
export type TmAgentState = 'queued' | 'running' | 'done' | 'partial' | 'blocked' | 'failed'

/** Effective verdict: file verdict if its turn >= the agent's latest turn, else 'none'. */
export type TmVerdictValue = 'none' | 'ok' | 'reject'

// ---------------------------------------------------------------- files on disk

/** `~/.terminal_manager/runs/<run_id>.json` (dir overridable by env TM_REGISTRY_DIR). */
export interface TmRegistryEntry {
  /** Schema version, currently 1. */
  version: number
  /** `<slug>-<YYYYMMDD>[-n]`, regex ^[a-z0-9]+(-[a-z0-9]+)*-[0-9]{8}(-[0-9]+)?$, equals the file name. */
  run_id: string
  /** Human title from `register --title`. */
  title: string
  /** Absolute realpath of the repo; matched against project paths (equal or ancestor, longest wins). */
  repo: string
  /** Absolute realpath of RUN_DIR. */
  run_dir: string
  /** Absolute path of the manager's plan file, or null. */
  plan_file: string | null
  /** Time of the first `register`. */
  started_at: TmIsoTime
  /** Null while the run is active; set by `run_agent.py finish`. */
  ended_at: TmIsoTime | null
  /** PID of the manager (Claude Code) process, or null if not given. */
  manager_pid?: number | null
  /** AgentDeck terminal the manager runs in ($AGENTDECK_TERMINAL_ID), null when started elsewhere. */
  terminal_id?: string | null
  /** Where `claude -p` agents write transcripts ($CLAUDE_CONFIG_DIR or ~/.claude, realpath). */
  claude_config_dir: string
  /** Absolute path of run_agent.py used for `watch`; fallback ~/.claude/skills/terminal_manager/run_agent.py. */
  runner?: string
}

/** One wave of `RUN_DIR/board.json`; display order is array order. */
export interface TmBoardWave {
  /** Wave id, e.g. "W1". */
  id: string
  /** Short label, e.g. "Build". */
  label: string
  /** Unit ids in this wave. */
  units: string[]
}

/** One unit of `RUN_DIR/board.json`; only `id` and `agent` are guaranteed, the rest may be missing. */
export interface TmBoardUnit {
  /** Unit id, unique within the board. */
  id: string
  /** Unit title. */
  title?: string
  /** run_agent NAME serving this unit (one agent per unit; an agent may serve several units). */
  agent: string
  /** run_agent MODEL spec as passed, e.g. "opus", "codex:gpt-6.1-sol", "gemini-…". */
  model?: string
  /** Effort level, null = CLI default. */
  effort?: TmEffort | null
  /** "ro" = launched with --ro. */
  mode?: 'rw' | 'ro'
  /** Shared tree or own git worktree. */
  isolation?: 'shared' | 'worktree'
  /** Size estimate. */
  size?: 'S' | 'M' | 'L'
  /** Risk estimate. */
  risk?: 'low' | 'med' | 'high'
  /** Unit ids this unit depends on. */
  deps?: string[]
}

/** `RUN_DIR/board.json`, written by the manager from its plan (rewritten when the plan changes). */
export interface TmBoardFile {
  /** Schema version, currently 1. */
  version: number
  /** Run title. */
  title: string
  /** One-line goal. */
  goal: string
  /** Waves in display order; units in no wave go to a synthetic wave {id:"-", label:"Unplanned"}. */
  waves: TmBoardWave[]
  /** All planned units. */
  units: TmBoardUnit[]
}

/** Parsed `RUN_DIR/<agent>.status` (existing 10-column TSV; see contract section 3). */
export interface TmAgentStatusLine {
  /** Agent name (taken from the file name, not column 0). */
  name: string
  /** Column 1; kept as string so unknown future tokens survive (unknown → derived 'failed'). */
  status: TmRawStatus | string
  /** Column 2. */
  result: TmRawResult | string
  /** Column 3; session/thread/conversation id, or "-". */
  session: string
  /** Column 4; context tokens, null while RUNNING ("-"). */
  ctx: number | null
  /** Column 5; wall seconds, null while RUNNING ("-"). */
  secs: number | null
  /** Column 6; "-" when empty, else space-separated tokens (e.g. "tree-unchanged"). */
  note: string
  /** Column 7; final-message head (≤240) or, while RUNNING, "started HH:MM:SS, log <path>". */
  head: string
  /** From `backend=<backend>:<model>`; null if the field is missing (older runner). */
  backend: TmBackend | null
  /** Model part of `backend=`; null if missing or "-". */
  model: string | null
  /** From `turn=<n>`; null if missing. */
  turn: number | null
}

/** One line of `RUN_DIR/turns.jsonl` (appended at turn start and turn end). */
export interface TmTurnEvent {
  /** Agent name. */
  agent: string
  /** 1-based turn number (same as the log file's <turn>). */
  turn: number
  /** Start or end of the turn. */
  event: 'start' | 'end'
  /** Event time. */
  at: TmIsoTime
  /** Backend of this turn. */
  backend: TmBackend
  /** Model part after "backend:"; "-" if unknown. */
  model: string
  /** Session id known at that moment, or "-". */
  session: string
  /** Start only: pid of the run_agent.py process (detects a dead RUNNING). */
  pid?: number
  /** End only: final status column. */
  status?: TmRawStatus | string
  /** End only: final result column. */
  result?: TmRawResult | string
  /** End only: context tokens. */
  ctx?: number
  /** End only: wall seconds. */
  secs?: number
  /** End only: final note column ("-" when empty). */
  note?: string
}

/** `RUN_DIR/<agent>.verdict`, written by `run_agent.py verdict`; latest wins. */
export interface TmVerdict {
  /** Schema version, currently 1. */
  version: number
  /** Manager's decision. */
  verdict: 'ok' | 'reject'
  /** Reason text, "" if omitted. */
  reason: string
  /** When the verdict was given. */
  at: TmIsoTime
  /** Agent's latest turn at that moment (0 if none). */
  turn: number
}

/** `RUN_DIR/summary.json`, written by `run_agent.py finish`. */
export interface TmRunSummary {
  /** Schema version, currently 1. */
  version: number
  /** End time (same value as registry ended_at). */
  ended_at: TmIsoTime
  /** Final gate result, null if not given. */
  gate: 'pass' | 'fail' | null
  /** Review summary text, null if not given. */
  review: string | null
  /** Free note, null if not given. */
  note?: string | null
}

// ---------------------------------------------------------------- view model (main → renderer)

/** Newest recognizable action of an agent (contract section 8); null in views means "-". */
export interface TmLastAction {
  /** Tool call or plain assistant text. */
  kind: 'tool' | 'text'
  /** Tool name ("Bash", "Read", "Edit", "mcp__x__y", …); null for kind 'text'. */
  tool: string | null
  /** Rendered "<Tool> <short arg>" or text, ≤80 chars, paths relative to repo or "~/…". */
  text: string
  /** Event time: claude transcript timestamp, codex log mtime; null if unknown. */
  at: TmIsoTime | null
  /** Where it was read from. */
  source: 'claude-transcript' | 'codex-log'
}

/** One turn bar for the Gantt, assembled from turns.jsonl start/end pairs. */
export interface TmTurnSpan {
  /** 1-based turn number. */
  turn: number
  /** start.at, or end.at − secs when start is missing; null if neither is known. */
  startedAt: TmIsoTime | null
  /** end.at; null while running or when lost. */
  endedAt: TmIsoTime | null
  /** True when there is no end event and the agent is not running this turn (runner died). */
  lost: boolean
  /** Backend of the turn. */
  backend: TmBackend
  /** Model part of the turn. */
  model: string
  /** Session id (latest known for this turn), or "-". */
  session: string
  /** Final status, null while open. */
  status: TmRawStatus | string | null
  /** Final result, null while open. */
  result: TmRawResult | string | null
  /** Context tokens at end, null while open. */
  ctx: number | null
  /** Wall seconds at end, null while open. */
  secs: number | null
}

/** One agent row of a run, assembled by main. */
export interface TmAgentView {
  /** Agent name. */
  name: string
  /** Ids of board units served by this agent (empty for unplanned agents like gate/reviewer). */
  unitIds: string[]
  /** Derived state (contract section 10). */
  state: TmAgentState
  /** True when the status file says RUNNING but the runner is gone (state is then 'failed'). */
  lost: boolean
  /** Note contains "tree-unchanged" (a DONE with it is almost certainly false). */
  treeUnchanged: boolean
  /** Parsed status line, null for queued agents. */
  status: TmAgentStatusLine | null
  /** Effective verdict. */
  verdict: TmVerdictValue
  /** Raw verdict file content, even when obsolete; null if absent. */
  verdictInfo: TmVerdict | null
  /** Turn bars in turn order (empty for runs without turns.jsonl). */
  turns: TmTurnSpan[]
  /** Latest action; null → render "-" (always null for agy). */
  lastAction: TmLastAction | null
  /** Backend: from the status line, else from the first unit's model spec; null if unknown. */
  backend: TmBackend | null
  /** Model: from the status line, else from the first unit's model spec; null if unknown. */
  model: string | null
}

/** Counts and durations precomputed by main for the summary card. */
export interface TmRunStats {
  /** Number of agents in `agents`. */
  agents: number
  /** Agents per derived state. */
  byState: Record<TmAgentState, number>
  /** Agents with effective verdict ok. */
  verdictOk: number
  /** Agents with effective verdict reject. */
  verdictReject: number
  /** Total turns across agents (from turns.jsonl, else sum of status turn=). */
  turns: number
  /** Sum of finished turn secs across agents. */
  agentSecs: number
  /** Seconds from registry started_at to ended_at (or now if active). */
  wallSecs: number
}

/** Everything the renderer needs to draw one run. */
export interface TmRunView {
  /** registry.run_id, the only handle the renderer sends back. */
  runId: string
  /** Derived run state. */
  state: TmRunState
  /** Registry entry as read from disk. */
  registry: TmRegistryEntry
  /** board.json, null if absent or unparsable. */
  board: TmBoardFile | null
  /** Agents: board order first, then extra agents by name. */
  agents: TmAgentView[]
  /** summary.json, null if absent. */
  summary: TmRunSummary | null
  /** Precomputed summary-card numbers. */
  stats: TmRunStats
  /** Newest mtime among files directly in RUN_DIR; null if RUN_DIR is missing. */
  lastActivityAt: TmIsoTime | null
}

/** Payload of tm getRuns and of the runsChanged push. */
export interface TmRunsSnapshot {
  /** Runs with ended_at null or started_at within 14 days, newest started_at first. */
  runs: TmRunView[]
  /** When main assembled this snapshot. */
  generatedAt: TmIsoTime
}

// ---------------------------------------------------------------- IPC

/** IPC channel names, same style as IPC_CHANNELS in ./ipc. */
export const TM_IPC_CHANNELS = {
  /** invoke → TmRunsSnapshot. */
  GET_RUNS: 'agentdeck:tm:getRuns',
  /** push main→renderer, payload TmRunsSnapshot, debounced ~250 ms. */
  RUNS_CHANGED: 'agentdeck:tm:runsChanged',
  /** invoke TmOpenAgentTerminalRequest → TmOpenTerminalResult. */
  OPEN_AGENT_TERMINAL: 'agentdeck:tm:openAgentTerminal',
  /** invoke TmNewRunTerminalRequest → TmOpenTerminalResult. */
  NEW_RUN_TERMINAL: 'agentdeck:tm:newRunTerminal'
} as const

/** Union of tm channel names. */
export type TmIpcChannel = (typeof TM_IPC_CHANNELS)[keyof typeof TM_IPC_CHANNELS]

/** Open a live `run_agent.py watch` terminal for one agent; main builds the command from the registry. */
export interface TmOpenAgentTerminalRequest {
  /** Renderer-generated UUID for the new terminal (same pattern as createTerminal). */
  terminalId: string
  /** TmRunView.runId; validated against the run_id regex and the registry. */
  runId: string
  /** Agent name; must be one of that run's agents. */
  agent: string
}

/** Open a Claude terminal in a project's path to start a new terminal_manager run. */
export interface TmNewRunTerminalRequest {
  /** Renderer-generated UUID for the new terminal. */
  terminalId: string
  /** Workspace project id; main resolves the path from the saved workspace. */
  projectId: string
}

/** What main spawned, so the renderer can add the tab to its workspace store. */
export interface TmOpenTerminalResult {
  /** Echo of the request's terminalId. */
  terminalId: string
  /** Suggested tab name, e.g. "tm: scout". */
  name: string
  /** Profile used ('shell' for watch terminals, 'claude' for new-run terminals). */
  profile: TerminalProfile
  /** Working directory main used (registry.repo or project path). */
  cwd: string
  /** Matching workspace project id, null if the run's repo matches no project. */
  projectId: string | null
}

/** Unsubscribe function returned by on* listeners. */
export type TmUnsubscribe = () => void

/** Preload API exposed as `window.tmBoard` (contextBridge.exposeInMainWorld('tmBoard', …)). */
export interface TmBoardApi {
  /** Current snapshot of all runs. */
  getRuns: () => Promise<TmRunsSnapshot>
  /** Subscribe to snapshot pushes; returns an unsubscribe function. */
  onRunsChanged: (callback: (snapshot: TmRunsSnapshot) => void) => TmUnsubscribe
  /** Spawn a read-only watch terminal for {runId, agent}. */
  openAgentTerminal: (request: TmOpenAgentTerminalRequest) => Promise<TmOpenTerminalResult>
  /** Spawn a Claude terminal in a project for a new run. */
  newRunTerminal: (request: TmNewRunTerminalRequest) => Promise<TmOpenTerminalResult>
}
