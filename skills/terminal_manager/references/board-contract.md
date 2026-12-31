# terminal_manager ↔ AgentDeck board contract (v1)

This file defines every file a terminal_manager run writes that the AgentDeck **read-only** board
reads, plus the `run_agent.py` subcommands that write them. Management stays in Claude; AgentDeck
only displays and opens viewer terminals. TypeScript mirror: `AgentDeck/src/shared/tmBoard.ts`.

## 0. General rules (all files)

- Encoding UTF-8. Timestamps are ISO 8601 **with offset**, second precision, local zone:
  Python `datetime.now().astimezone().isoformat(timespec="seconds")` → `"2026-12-21T14:45:46+03:00"`.
  (Claude transcript timestamps are UTC `...Z` with milliseconds; readers accept both.)
- JSON files (registry, board.json, `.verdict`, summary.json) are written **atomically**: write
  `<file>.tmp-<pid>` in the same dir, then `os.replace`. Readers still treat a missing, empty or
  unparsable file as "absent for now" and retry on the next change. Never throw.
- `turns.jsonl` is append-only, one JSON object + `\n` per `write()` call. Readers ignore lines
  that do not parse (including an unterminated last line).
- `<agent>.status` is NOT atomic today (`open("w")` + write): an empty/partial read means
  "unchanged, retry".
- Readers ignore unknown fields. `version` > 1 → best effort with known fields.
- Agent names (`<agent>`) match `^[A-Za-z0-9][A-Za-z0-9._-]*$` (they are used as file names).
- The manager owns RUN_DIR; AgentDeck never writes anything anywhere in this contract.

### File inventory of a RUN_DIR

| File | Writer | New? | Purpose |
|---|---|---|---|
| `board.json` | manager (Write tool) | new | plan: waves, units |
| `<agent>.status` | run_agent.py | existing | one-line TSV, latest turn |
| `<agent>.<turn>.log` | run_agent.py | existing | raw CLI output of that turn |
| `<agent>.last` | run_agent.py | existing | full final message of latest turn |
| `<agent>.<turn>.lastmsg` | codex only | existing | codex `-o` final message |
| `<agent>.prompt.md` | manager | existing | brief |
| `turns.jsonl` | run_agent.py | new | turn start/end events (Gantt) |
| `<agent>.verdict` | `run_agent.py verdict` | new | manager's accept/reject |
| `summary.json` | `run_agent.py finish` | new | gate, review, end time |
| `ledger.md` | manager | existing | human log (not parsed) |

---

## 1. Registry: `~/.terminal_manager/runs/<run_id>.json`

Directory: `$TM_REGISTRY_DIR` if set and non-empty, else `~/.terminal_manager/runs/`
(created with `mkdir -p`, mode 0700). AgentDeck main reads the same env var from its own process
env with the same default. One file per run; file name MUST equal `<run_id>.json` (readers skip
mismatches).

```json
{
  "version": 1,
  "run_id": "agentdeck-board-20261221",
  "title": "AgentDeck read-only board",
  "repo": "/Users/you/projects/my-app",
  "run_dir": "/private/tmp/claude-501/s/0272…/scratchpad/tm-agentdeck-board",
  "plan_file": "/Users/you/.claude/plans/my-app-board.md",
  "started_at": "2026-12-21T14:44:10+03:00",
  "ended_at": null,
  "manager_pid": 48211,
  "terminal_id": "23b95431-0363-439b-95e9-eb146ad61bb2",
  "claude_config_dir": "/Users/you/.claude",
  "runner": "/Users/you/.claude/skills/terminal_manager/run_agent.py"
}
```

| Field | Type | Rule |
|---|---|---|
| `version` | int | `1` |
| `run_id` | string | see below |
| `title` | string | from `--title` |
| `repo` | string | `os.path.realpath(--repo)`, absolute, no trailing slash |
| `run_dir` | string | `os.path.realpath(RUN_DIR)` |
| `plan_file` | string \| null | `realpath(--plan)` or null |
| `started_at` | ISO | time of first `register` |
| `ended_at` | ISO \| null | null while active; set by `finish` |
| `manager_pid` | int \| null | from `--manager-pid`, else null |
| `terminal_id` | string \| null | `$AGENTDECK_TERMINAL_ID` of the shell that ran `register`: the AgentDeck tab the agents are attached to. Null or a closed tab → AgentDeck draws a tab for the run itself. A later `register` from another AgentDeck terminal updates it. |
| `claude_config_dir` | string | `realpath($CLAUDE_CONFIG_DIR)` if set and non-empty, else `realpath(~/.claude)`. This is where `claude -p` agents (which inherit the manager's env) write transcripts. |
| `runner` | string | `os.path.realpath(__file__)` of the run_agent.py that registered; AgentDeck uses it for `watch`. Fallback if missing/nonexistent: `~/.claude/skills/terminal_manager/run_agent.py`. |

**run_id**: `<slug>-<YYYYMMDD>` (local date of registration), optionally `-<n>`.
Regex: `^[a-z0-9]+(-[a-z0-9]+)*-[0-9]{8}(-[0-9]+)?$`, max 64 chars.
Slug from `--title`: map Turkish letters (`ı→i ş→s ğ→g ü→u ö→o ç→c`, uppercase too), NFKD and
drop combining marks, lowercase, every run of non-`[a-z0-9]` → `-`, trim `-`, cut to 40 chars
(trim `-` again), empty → `run`. If `<run_id>.json` exists for a **different** `run_dir`, append
`-2`, `-3`, … until free.

**Project matching (AgentDeck)**: normalize both sides (`path.resolve` + `fs.realpathSync`, no
trailing slash). A run belongs to a project when `repo === project.path` or `repo` starts with
`project.path + "/"`; if several projects match, the longest `project.path` wins.

---

## 2. `RUN_DIR/board.json` (manager writes from its plan)

Written once after the plan is made (Write tool or any atomic write) and rewritten whenever the
plan changes (added/replaced agent, new wave). An agent may serve several units; each unit has
exactly one agent.

```json
{
  "version": 1,
  "title": "AgentDeck read-only board",
  "goal": "Live read-only view of terminal_manager runs inside AgentDeck",
  "waves": [
    { "id": "W0", "label": "Scout + contract", "units": ["U0", "U1"] },
    { "id": "W1", "label": "Build", "units": ["U2", "U3"] }
  ],
  "units": [
    { "id": "U0", "title": "Map the code", "agent": "scout", "model": "codex:gpt-6.1-terra",
      "effort": "medium", "mode": "ro", "isolation": "shared", "size": "S", "risk": "low", "deps": [] },
    { "id": "U1", "title": "Write the contract", "agent": "contract", "model": "opus",
      "effort": "high", "mode": "rw", "isolation": "shared", "size": "M", "risk": "med", "deps": ["U0"] },
    { "id": "U2", "title": "run_agent.py changes", "agent": "py", "model": "sonnet",
      "effort": null, "mode": "rw", "isolation": "shared", "size": "M", "risk": "med", "deps": ["U1"] },
    { "id": "U3", "title": "AgentDeck watcher + UI", "agent": "ui", "model": "codex:gpt-6.1-sol",
      "effort": "high", "mode": "rw", "isolation": "worktree", "size": "L", "risk": "high", "deps": ["U1"] }
  ]
}
```

| Field | Type | Rule |
|---|---|---|
| `version` | int | `1` |
| `title`, `goal` | string | free text |
| `waves[]` | `{id, label, units:[unit_id]}` | display order = array order |
| `units[].id` | string | unique within the board |
| `units[].title` | string | |
| `units[].agent` | string | run_agent NAME (matches `<agent>.status`) |
| `units[].model` | string | run_agent MODEL spec exactly as passed: `opus`, `sonnet`, `claude-opus-5-5`, `codex:gpt-6.1-sol`, `gpt-…`, `agy:…`, `gemini-…` |
| `units[].effort` | `low\|medium\|high\|xhigh\|max\|null` | null = CLI default |
| `units[].mode` | `rw\|ro` | `ro` = launched with `--ro` |
| `units[].isolation` | `shared\|worktree` | |
| `units[].size` | `S\|M\|L` | |
| `units[].risk` | `low\|med\|high` | |
| `units[].deps` | `[unit_id]` | may be empty |

Required for a reader to use a unit: `id` and `agent`; every other field may be missing (treat as
null / `[]`). A unit not listed in any wave goes into a synthetic wave `{id:"-", label:"Unplanned"}`
at the end.

---

## 3. `RUN_DIR/<agent>.status` (EXISTING, do not redesign)

One line, tab-separated, `\n`-terminated, overwritten at turn start and turn end by
`run_agent.py`. Exactly 10 fields as written today:

```
name  status  result  session  ctx  secs  note  head  backend=<backend>:<model>  turn=<n>
```

Final line (real example, head shortened):
```
scout	SUCCESS	DONE	01a2986c-05f5-7932-8640-36764fdd6f77	35327	59	codex-quota:23%/5h,15%/wk	Use this map to split work at the IPC contract: …	backend=codex:gpt-6.1-terra	turn=1
```

RUNNING line (written just before the CLI starts; real example):
```
contract	RUNNING	-	48d57c98-4375-4226-b839-accce26d2fa1	-	-	-	started 14:45:46, log /private/tmp/…/tm-agentdeck-board/contract.1.log	backend=claude:opus	turn=1
```

| # | Column | Values |
|---|---|---|
| 0 | name | agent name |
| 1 | status | `RUNNING` \| `SUCCESS` \| `FAIL` \| `TIMEOUT` \| `QUOTA` \| `DENIED` \| `TAMPER` \| `STOPPED` \| `CTXFULL` |
| 2 | result | `DONE` \| `PARTIAL` \| `BLOCKED` \| `-` (no `RESULT:` line; always `-` while RUNNING) |
| 3 | session | claude: session UUID (known even while RUNNING, pre-assigned); codex: thread id (`-` while RUNNING on a fresh session, the resumed id on `--resume`); agy: conversation id or `-` |
| 4 | ctx | integer tokens; `-` while RUNNING |
| 5 | secs | integer wall seconds; `-` while RUNNING |
| 6 | note | `-` when empty, else space-separated tokens such as `denied:Bash,Edit`, `codex-quota:23%/5h,15%/wk`, `tree-unchanged`, `no-tamper-check(not a git tree)`, `worktree changed during read-only run`, `stopped by manager`, `missing binary: <x>`, `runner error: <...>`, `prompt unreadable: <...>`. Always `-` while RUNNING. |
| 7 | head | final: first 240 chars of the final message, whitespace collapsed to single spaces, or `see <log path>` if empty. **RUNNING: `started HH:MM:SS, log <abs log path>`** (local wall time, no date). |
| 8 | `backend=` | `backend=claude:opus`, `backend=codex:gpt-6.1-terra`, `backend=agy:gemini-…`; `backend=-` on the prompt-unreadable FAIL |
| 9 | `turn=` | `turn=<int>`, 1-based, equals the `<turn>` of `<agent>.<turn>.log` |

Note: the brief described the "started…" text as the note; in the real file it is column 7
(head) and note is `-`. This table is what consumers must parse.

**Parsing rule** (consumers): strip trailing `\r?\n`, split on `\t`. Columns 0–6 positional. Then
pop trailing fields while they match `^backend=` / `^turn=`; whatever remains from index 7 on is
the head (join with `\t`, defensive). Missing `backend=`/`turn=` (files from older runners) → null.
`ctx`/`secs` = int or null (`-`). The agent name is taken from the file name
(`<agent>.status`), not column 0. Fewer than 8 columns → ignore the file this round.

---

## 4. `RUN_DIR/turns.jsonl` (NEW, appended by run_agent.py)

One `start` line right after the RUNNING status is written; one `end` line right after the final
status is written (every exit path, including STOPPED/TIMEOUT/runner error). The prompt-unreadable
early exit writes only an `end` line (no `start`).

```json
{"agent":"contract","turn":1,"event":"start","at":"2026-12-21T14:45:46+03:00","backend":"claude","model":"opus","session":"48d57c98-4375-4226-b839-accce26d2fa1","pid":51234}
{"agent":"scout","turn":1,"event":"end","at":"2026-12-21T14:46:45+03:00","backend":"codex","model":"gpt-6.1-terra","session":"01a2986c-05f5-7932-8640-36764fdd6f77","status":"SUCCESS","result":"DONE","ctx":35327,"secs":59,"note":"codex-quota:23%/5h,15%/wk"}
```

| Field | On | Type | Rule |
|---|---|---|---|
| `agent` | both | string | |
| `turn` | both | int | same as `turn=` |
| `event` | both | `"start"\|"end"` | |
| `at` | both | ISO w/ offset | |
| `backend` | both | `claude\|codex\|agy\|-` | |
| `model` | both | string | model part after `backend:` (`opus`, `gpt-6.1-sol`); `-` if unknown |
| `session` | both | string | as the status column at that moment (`-` if unknown) |
| `pid` | start | int | pid of the run_agent.py process (lets readers detect a dead RUNNING) |
| `status` | end | string | final status column |
| `result` | end | string | final result column |
| `ctx` | end | int | |
| `secs` | end | int | |
| `note` | end | string | optional, final note column (`-` when empty) |

**Turn spans** (reader): pair `start`/`end` by `(agent, turn)`; the latest line of each kind wins.
`startedAt` = start.at or null; `endedAt` = end.at or null; if start is missing but end has `secs`,
`startedAt = end.at − secs`. An open span (no end) whose agent is `running` on that turn extends to
"now"; any other open span is `lost` (runner died).

---

## 5. `RUN_DIR/<agent>.verdict` (NEW)

Written by `run_agent.py verdict RUN_DIR <agent> ok|reject ["<reason>"]`. Overwritten; latest wins.

```json
{"version":1,"verdict":"reject","reason":"writes outside its write-set (src/main/ipc.ts)","at":"2026-12-21T15:10:02+03:00","turn":1}
```

| Field | Type | Rule |
|---|---|---|
| `version` | int | `1` |
| `verdict` | `ok\|reject` | |
| `reason` | string | `""` if omitted |
| `at` | ISO | |
| `turn` | int | the agent's latest turn when the verdict was given: `turn=` of `<agent>.status`, else max `<turn>` of `<agent>.<turn>.log`, else `0` |

**Effective verdict** (reader): `none` if no file; the file's verdict if `verdict.turn >= latest
turn of the agent`; otherwise `none` (a newer turn makes an older verdict obsolete; the raw object
is still exposed).

---

## 6. `RUN_DIR/summary.json` (NEW)

Written by `run_agent.py finish …`; rewriting it (finish again) overwrites.

```json
{"version":1,"ended_at":"2026-12-21T16:02:40+03:00","gate":"pass","review":"codex reviewer: 3 findings, 2 fixed, 1 dropped (false positive)","note":null}
```

| Field | Type | Rule |
|---|---|---|
| `version` | int | `1` |
| `ended_at` | ISO | same value written into the registry |
| `gate` | `pass\|fail\|null` | from `--gate` |
| `review` | string \| null | from `--review` |
| `note` | string \| null | from `--note` |

Everything else on the summary card (agent counts, turns, durations, failures, verdicts) is derived
by the reader from the other files.

---

## 7. New run_agent.py subcommands

Dispatched on `sys.argv[1]` like the existing `status` (before argparse of the agent form). All
take RUN_DIR as given and resolve it with `realpath`. Exit codes: `0` ok, `2` usage/validation
error (message on stderr), `1` I/O error. The registry entry of a RUN_DIR is found by scanning the
registry dir for an entry whose `run_dir` equals `realpath(RUN_DIR)`.

### `register RUN_DIR --repo <path> --title <t> [--plan <file>] [--manager-pid <pid>]`
- Creates RUN_DIR if missing; requires `--repo` to be an existing directory (else exit 2).
- If `RUN_DIR/board.json` exists it is parsed and validated (non-fatal: a warning on stderr).
- If an entry for this RUN_DIR already exists: update `title`, `repo`, `plan_file`,
  `manager_pid` (only if the flag is given), `claude_config_dir`, `runner`; keep `run_id`,
  `started_at`, `ended_at`. Otherwise create a new entry (section 1) with `ended_at: null`.
- Stdout: the run_id, one line.
- `--manager-pid` is an addition to the brief's syntax. Recommended manager call from Claude's
  Bash tool: `--manager-pid $PPID` (the Claude Code process). Omitted → null (stale detection
  then uses only the 30-minute rule).

### `verdict RUN_DIR <agent> ok|reject ["<reason>"]`
- Exit 2 if `<agent>` is not a valid name, or neither `<agent>.status` exists nor board.json
  lists the agent.
- Writes `<agent>.verdict` (section 5). Stdout: the JSON written, one line.

### `finish RUN_DIR [--gate pass|fail] [--review "<text>"] [--note "<text>"]`
- Writes `summary.json` (section 6) and sets `ended_at` (same value) in the registry entry.
  No registry entry → still writes summary.json, warning on stderr, exit 0.
- Agents still `RUNNING` → warning on stderr only; finish never stops agents.
- Stdout: path of summary.json.

### `watch RUN_DIR <agent>`
Long-running, strictly read-only, human-readable live viewer for a pty. Polls every 1 s (stdlib
only). AgentDeck runs it as `python3 <registry.runner> watch <registry.run_dir> <agent>`.

Behaviour:
1. Header line: `terminal_manager watch · <registry title or RUN_DIR basename> · <agent>`.
2. No status file yet → prints once `… waiting for <agent> to start`, keeps polling.
3. On start, prints a backlog of the last ≤ 20 recognizable events of the current turn, then
   follows new events. Event source per backend as in section 8 (claude transcript, codex
   `<agent>.<turn>.log`, agy: none). For claude the transcript may not exist yet → keep polling.
4. Follows across turns: when `turn=` (or a new `start` in turns.jsonl) changes, switch to the new
   turn's source (claude `--resume` continues the same transcript file; codex gets a new log).
5. Exits 0 when (registry `ended_at` is set or summary.json exists) and the agent's status is not
   `RUNNING`; prints `◆ run finished` first. Exits 0 on SIGTERM/SIGINT/SIGHUP (no traceback).
   Exit 2 if RUN_DIR does not exist.

Output: one event per line, `HH:MM:SS <glyph> <text>` (local time of the event: claude transcript
`timestamp`, turns.jsonl `at`, otherwise the time it was observed). Lines are plain text; ANSI
colors only when stdout is a TTY and `NO_COLOR` is unset.

| Glyph | Event | Text | Color |
|---|---|---|---|
| `▶` | turn start | `turn 2 · claude:opus · session 48d57c98` (first 8 chars of session, omitted if `-`) | cyan |
| `·` | tool call | LastAction render (section 8), e.g. `Read src/main/ipc.ts` | default, time dim |
| `»` | assistant text | first line, whitespace collapsed, ≤ 120 chars | dim |
| `■` | turn end | `turn 2 SUCCESS DONE · 312s · ctx 84213` + ` · <note>` if note ≠ `-` | green SUCCESS+DONE, yellow PARTIAL/BLOCKED/`-`, red otherwise |
| `=` | final result | `RESULT <result>: <head>` (status head column, ≤ 240) printed right after `■` | bold |
| `✔`/`✖` | verdict appears/changes | `verdict ok · <reason>` / `verdict reject · <reason>` | green / red |
| `…` | waiting | `waiting for <agent> to start` | dim |
| `◆` | exit | `run finished` | dim |

Example:
```
terminal_manager watch · AgentDeck read-only board · contract
14:45:46 ▶ turn 1 · claude:opus · session 48d57c98
14:45:52 · Bash cat run_agent.py
14:46:03 · Read ~/.claude/skills/terminal_manager/SKILL.md
14:52:10 » Writing the contract doc now
14:58:31 · Write ~/.claude/skills/terminal_manager/references/board-contract.md
15:04:12 ■ turn 1 SUCCESS DONE · 1106s · ctx 98211
15:04:12 = RESULT DONE: Contract written: board-contract.md + src/shared/tmBoard.ts …
15:10:02 ✖ verdict reject · missing example for summary.json
```

---

## 8. Transcript discovery and "last action"

### Common rule
- Read only the last **16384 bytes** of the source file. If the read started at offset > 0, drop
  the first (possibly partial) line. Parse lines as JSON, skip failures.
- Scan **backward** for the newest recognizable event (below). Render it as
  `"<Tool> <short arg>"` (trimmed), max **80 chars** total: if longer, cut to 79 and append `…`.
- Paths in the arg: if under `registry.repo + "/"` → relative to repo; else if under `$HOME` →
  `~/…`; else unchanged.
- Bash/command args: first line only, whitespace collapsed.
- Result: `LastAction {kind:"tool"|"text", tool, text, at, source}` or null. Unknown shape,
  missing file, I/O error → null, never throw.
- Main keeps the last non-null LastAction per (agent, turn) and replaces it only with a newer
  non-null one (a single line > 16 KB, e.g. a big Write, would otherwise blank it).

### Claude backend (`claude -p`)
File: `<registry.claude_config_dir>/projects/*/<session>.jsonl` (session = status column 3, a
UUID; `-` → null). The project dir is the agent's cwd with `/` and `.` turned into `-` (e.g.
`-private-tmp-…-tm-slides`); use the glob, do not compute it. Multiple matches → newest mtime.

Observed in Claude Code `2.1.353` transcripts, both interactive (`entrypoint:"cli"`) and `claude -p`
(`entrypoint:"sdk-cli"`).

One API message is split into **several lines, one per content block** (a `thinking` line, a
`text` line, a `tool_use` line), all with the same `message.id`. Many other line types exist
(`system`, `user`, `api-request`, `data-flow-records`, `cost-state`, `last-prompt`, `mode`,
`attachment`, `file-history-snapshot`, …): skip them.

Tool call line (redacted, irrelevant keys elided):
```json
{"parentUuid":"…","isSidechain":false,"type":"assistant","timestamp":"2026-12-21T11:45:48.912Z","sessionId":"00000000-…","cwd":"/Users/you/projects/…","entrypoint":"sdk-cli","version":"2.1.353","uuid":"…",
 "message":{"model":"claude-opus-5-5","id":"msg_…","type":"message","role":"assistant",
   "content":[{"type":"tool_use","id":"toolu_…","name":"Bash","input":{"command":"sed -n 150,165p run_agent.py","description":"Check launch flags"},"caller":{"type":"direct"}}],
   "stop_reason":"tool_use","usage":{"input_tokens":2,"cache_read_input_tokens":210646,"…":"…"}}}
```
Plain assistant text line:
```json
{"type":"assistant","timestamp":"2026-12-21T11:45:54.706Z","isSidechain":false,"sessionId":"00000000-…","uuid":"…",
 "message":{"id":"msg_…","role":"assistant","content":[{"type":"text","text":"W0 running: scout (Codex, read-only)…"}],"stop_reason":"end_turn"}}
```
Tool results come back as `{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"toolu_…","content":"…","is_error":false}]}}` — not an action, skip.
Thinking lines have `content:[{"type":"thinking","thinking":"","signature":"…"}]` — skip.

Recognizable: `type=="assistant"`, `isSidechain!==true`, `message.content` is an array; take the
**last** content item that is `tool_use` (→ kind `tool`) or `text` with non-blank text (→ kind
`text`). `at` = the line's `timestamp`.

Observed `tool_use` names and input keys → short arg:

| name | input keys seen | short arg |
|---|---|---|
| `Bash` | `command`, `description`, `timeout`, `run_in_background` | `command` |
| `Read` | `file_path`, `limit`, `allow_large` | path(`file_path`) |
| `Edit` | `file_path`, `old_string`, `new_string`, `replace_all` | path(`file_path`) |
| `Write` | `file_path`, `content` | path(`file_path`) |
| `Agent` | `description`, `prompt`, `subagent_type` | `description` |
| `Skill` | `skill`, `args` | `skill` |
| `WebSearch` | `query`, `mode`, `allowed_domains` | `query` |
| `ToolSearch` | `query`, `max_results` | `query` |
| `TaskStop` | `task_id` | `task_id` |
| `AskUserQuestion` | `questions` | `""` |
| `mcp__<server>__<tool>` | varies | first string value of the default list |
| `Grep` / `Glob` (not seen in recent files; Claude Code schema) | `pattern`, `path` | `pattern` |
| `NotebookEdit` (schema) | `notebook_path` | path(`notebook_path`) |
| `WebFetch` (schema) | `url`, `prompt` | `url` |
| anything else | | first string-valued key among `file_path, notebook_path, path, command, pattern, query, url, description, skill` (path keys shortened), else `""` |

Text render: kind `text`, tool null, text = first line, whitespace collapsed, same 80-char rule.

### Codex backend (`codex exec --json`)
File: `RUN_DIR/<agent>.<turn>.log` for the agent's latest turn. It is JSONL **mixed with non-JSON
stderr lines** (e.g. a leading `WARNING: This thread is configured…`): skip lines that do not start
with `{` or do not parse. Events carry **no timestamps**: `at` = the log file's mtime (ISO).

Observed in `RUN_DIR/scout.1.log` of the current run (codex-cli 0.178.0,
`gpt-6.1-terra`), and rollout `~/.codex/sessions/2026/12/21/rollout-2026-12-21T14-45-47-01a2986c-….jsonl`
(tail only). Observed event shapes (redacted):
```json
{"type":"thread.started","thread_id":"01a2986c-…"}
{"type":"turn.started"}
{"type":"item.completed","item":{"id":"item_0","type":"agent_message","text":"Read-only scan started…","phase":"commentary"}}
{"type":"item.started","item":{"id":"item_1","type":"tool_call","tool":"exec"}}
{"type":"item.started","item":{"id":"item_2","type":"command_execution","command":"/bin/zsh -lc \"rg -n 'spawnTerminal' src\"","aggregated_output":"","exit_code":null,"status":"in_progress"}}
{"type":"item.completed","item":{"id":"item_2","type":"command_execution","command":"/bin/zsh -lc \"…\"","aggregated_output":"…","exit_code":1,"status":"failed"}}
{"type":"item.completed","item":{"id":"item_1","type":"tool_call","tool":"exec"}}
{"type":"item.completed","item":{"id":"item_9","type":"agent_message","text":"…","phase":"final_answer"}}
{"type":"turn.completed","usage":{"input_tokens":158845,"cached_input_tokens":135023,"cache_write_input_tokens":0,"output_tokens":2424,"reasoning_output_tokens":8}}
```
`command_execution.status`: `in_progress` | `completed` | `failed`. `agent_message.phase`:
`commentary` | `final_answer`. `tool_call` (tool `exec`) is a wrapper around the
`command_execution` items: skip it.

**File changes were not observed** in the observed logs (0 `file_change` items in all local codex logs;
this codex build edits files through `exec` commands, which appear as `command_execution`). From
the `codex exec --json` event schema, accept if present:
`{"type":"item.completed","item":{"id":"…","type":"file_change","changes":[{"path":"/abs/x.ts","kind":"update"}],"status":"completed"}}`
(`kind`: `add|delete|update`). Also schema-only, not observed: `mcp_tool_call` (`server`, `tool`),
`web_search` (`query`). `reasoning`, `todo_list`, `error` items: skip.

Recognizable, scanning `item.started`/`item.completed` backward:

| item.type | render |
|---|---|
| `command_execution` | `Bash <cmd>`; unwrap `^/bin/(ba\|z)?sh -lc (['"])(.*)\2$` → group 3, unescape `\"` → `"` |
| `file_change` | `Edit <path(changes[0].path)>` + ` +<n-1>` if more changes |
| `mcp_tool_call` | `<server>/<tool>` (tool = that string, arg `""`) |
| `web_search` | `WebSearch <query>` |
| `agent_message` | kind `text`, first line of `text` |

The rollout file (`~/.codex/sessions/YYYY/MM/DD/rollout-*-<thread_id>.jsonl`) has timestamped
lines `{timestamp, ordinal, type: session_meta|event_msg|response_item|turn_context|world_state|token_usage_record, payload:{type,…}}`,
but tool calls there are `response_item` / `payload.type:"custom_tool_call"`, `name:"exec"`, with a
JavaScript program as `input`: not human-readable. Do not use it for last action (run_agent.py
already reads it for ctx/quota).

### agy backend
No live events. LastAction = null; UI shows `-`. `watch` prints only status/turn/verdict lines.

---

## 9. Run state (exactly three)

- `finished`: registry `ended_at` is non-null, or `summary.json` exists.
- `stale`: not finished AND (
  (`manager_pid` non-null AND process not alive — `kill(pid, 0)` fails with ESRCH; EPERM = alive)
  OR (newest mtime among regular files directly in RUN_DIR (non-recursive) is > 30 min old AND no
  agent is derived `running`) ). RUN_DIR missing → `stale`.
- `active`: otherwise.

---

## 10. Derived agent state (UI)

Agent list = agents of board.json units (first-appearance order) ∪ `*.status` file names (extra
agents such as gate/reviewer, sorted by name, appended).

| Derived state | Condition |
|---|---|
| `queued` | in board.json, no `<agent>.status` |
| `running` | status `RUNNING`, and NOT lost |
| `done` | `SUCCESS` + `DONE` |
| `partial` | `SUCCESS` + `PARTIAL`, or `SUCCESS` + `-` (no RESULT line: needs the manager, same as partial) |
| `blocked` | `SUCCESS` + `BLOCKED` |
| `failed` | `FAIL` \| `TIMEOUT` \| `QUOTA` \| `DENIED` \| `TAMPER` \| `STOPPED` \| `CTXFULL`, any unknown status token, or a lost RUNNING |

**Lost RUNNING**: status `RUNNING` and (the matching turns.jsonl `start.pid` is known and not
alive, or the run state is `stale`/`finished`). Shown as failed with `lost: true` (SKILL: "RUNNING
but no live task → treat as STOPPED").

Orthogonal: verdict `none | ok | reject` (effective verdict, section 5). Flag
`treeUnchanged = note contains "tree-unchanged"` (a DONE with it is almost certainly false).

---

## 11. AgentDeck IPC (summary; types in `src/shared/tmBoard.ts`, preload API `TmBoardApi` exposed as `window.tmBoard`)

- `agentdeck:tm:getRuns` (invoke) → `TmRunsSnapshot`.
- `agentdeck:tm:runsChanged` (push main→renderer, debounced ~250 ms) → full `TmRunsSnapshot`.
- `agentdeck:tm:openAgentTerminal` (invoke `{terminalId, runId, agent}`) → main spawns a pty in
  `registry.repo` running `python3 <runner> watch <run_dir> <agent>`.
- `agentdeck:tm:newRunTerminal` (invoke `{terminalId, projectId}`) → main spawns a Claude terminal
  in that project's path for starting a new `/terminal_manager` run.
- Snapshot contents: every registry entry with `ended_at` null or `started_at` within the last 14
  days, newest `started_at` first.
- Security: the renderer sends only ids (runId, agent name, projectId, its own terminal UUID);
  never paths or commands. Main validates `runId` against the regex, the agent against the known
  agent list of that run, and builds every path/command from the registry.

### Context limit and manager summaries

`CTXFULL` is a terminal status: resume was blocked before starting the CLI because the last recorded ctx exceeded `--ctx-limit` (default 120000, env TM_CTX_LIMIT; 0 disables). Result is `-`, ctx retains the recorded value, secs is 0, and note names `--continue-from OLD_AGENT`. `--force-resume` overrides the guard. It uses the existing status columns and turns.jsonl end format; no fields change. Like other recorded CLI failures, it exits 0. Readers treating unknown statuses as failed remain compatible.

`brief RUN_DIR AGENT` prints the status fields followed by at most 25 lines / 2500 characters from `.last`, preserving the final RESULT/FILES/NOTES lines (oversized lines are truncated). Writers maintain `<agent>.handoff.md` (max 40 lines) and `<agent>.report.md`; `--continue-from OLD_AGENT` saves the composed original brief, handoff (or first 6000 characters of `.last`), and new instruction as `<new>.prompt.md`, without resuming the old session.
