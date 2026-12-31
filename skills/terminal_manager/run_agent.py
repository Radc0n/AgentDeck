#!/usr/bin/env python3
"""Run one headless agent turn (claude / codex / agy) and print a one-line TSV summary.

Usage:
  run_agent.py NAME MODEL WORKDIR PROMPT_FILE [--resume ID] [--ro] [--effort E]
               [--timeout SEC] [--run-dir DIR] [--ctx-limit N] [--force-resume]
               [--continue-from OLD_AGENT]
  run_agent.py brief RUN_DIR AGENT    # bounded manager summary
  run_agent.py status RUN_DIR          # print every agent's last status line

MODEL routing:
  codex:<m> | gpt-*            -> Codex CLI   (codex exec --json)
  agy:<m>   | gemini-*         -> Antigravity (agy -p; agy:claude-opus-5-5-high runs Claude on agy quota)
  claude:<m>| anything else    -> Claude Code (claude -p), e.g. opus, sonnet, haiku, claude-opus-5-5

Files written to RUN_DIR (default: the prompt file's directory):
  NAME.<turn>.log   raw CLI output of that turn
  NAME.last         final message of the latest turn (full text)
  NAME.status       the TSV line below (latest turn)

Stdout (TSV): name status result session ctx secs note head
  status: SUCCESS | FAIL | TIMEOUT | QUOTA | DENIED | TAMPER | STOPPED  (RUNNING while in flight)
  result: DONE | PARTIAL | BLOCKED | -   (from the agent's 'RESULT:' line)
  ctx:    context tokens of the agent's last model call (guarded by --ctx-limit; default 120000)
  note:   backend extras (codex quota use, denied actions, ...); "tree-unchanged" = a writer run
          left the git tree exactly as it was (a DONE with this note is almost certainly false)
"""
import argparse
import glob
import hashlib
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import time
import uuid
import unicodedata
from datetime import datetime

AGY_BIN = "agy"  # resolve executable on PATH; shell aliases are not visible here
QUOTA_RE = re.compile(r"RESOURCE_EXHAUSTED|quota reached|usage limit reached|rate limit reached|rate_limit_error"
                      r"|hit your (usage )?limit|insufficient_quota|(code|status|HTTP)\W{0,3}429", re.I)
RESULT_RE = re.compile(r"^\s*\**RESULT\**\s*:\s*\**\s*(DONE|PARTIAL|BLOCKED)", re.I | re.M)
RO_PREAMBLE = ("READ-ONLY TASK: do not create, modify, move or delete any file in the workspace "
               "(no scratch files either). Read, search and run read-only commands only; put "
               "everything you produce in your final reply.\n\n")


def backend_of(model):
    if ":" in model:
        b, m = model.split(":", 1)
        if b in ("claude", "codex", "agy"):
            return b, m
    if model.startswith("gpt-"):
        return "codex", model
    if model.startswith("gemini"):
        return "agy", model
    return "claude", model


class Stopped(Exception):
    pass


WINDOWS = os.name == "nt"
# Windows has no SIGHUP
STOP_SIGNALS = tuple(getattr(signal, n) for n in ("SIGTERM", "SIGINT", "SIGHUP", "SIGBREAK") if hasattr(signal, n))


def resolve_cmd(cmd):
    """Windows does not find npm shims (codex.cmd) by bare name. cmd.exe cuts batch arguments at newlines."""
    if not WINDOWS:
        return cmd
    exe = shutil.which(cmd[0]) or cmd[0]
    if exe.lower().endswith((".cmd", ".bat")) and any("\n" in a for a in cmd[1:]):
        raise OSError(f"{exe}: a batch launcher cannot take a multi-line argument; install the native .exe")
    return [exe, *cmd[1:]]


def kill_group(p):
    """SIGTERM the agent's whole process group, give it a grace period, then SIGKILL any survivor
    (a descendant may outlive or ignore SIGTERM even after the CLI itself exited)."""
    if WINDOWS:
        subprocess.run(["taskkill", "/T", "/F", "/PID", str(p.pid)], capture_output=True)
        try:
            p.wait(10)
        except subprocess.TimeoutExpired:
            pass
        return
    try:
        os.killpg(p.pid, signal.SIGTERM)
    except ProcessLookupError:
        return
    try:
        p.wait(10)
    except subprocess.TimeoutExpired:
        pass
    time.sleep(1)
    try:
        os.killpg(p.pid, signal.SIGKILL)
    except ProcessLookupError:
        pass
    try:
        p.wait(5)
    except subprocess.TimeoutExpired:
        pass


def run(cmd, cwd, stdin_text, log_path, timeout, env=None):
    """Run cmd in its own process group; kill the whole group on timeout or when this runner is stopped."""
    t0 = time.time()
    with open(log_path, "w", encoding="utf-8") as log:
        p = subprocess.Popen(resolve_cmd(cmd), cwd=cwd, stdin=subprocess.PIPE if stdin_text is not None else subprocess.DEVNULL,
                             stdout=log, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace",
                             start_new_session=True, env=env)

        def on_stop(signum, _frame):  # TaskStop / Ctrl-C / closed terminal: don't leave an orphan agent
            kill_group(p)
            raise Stopped(signum)
        for s in STOP_SIGNALS:
            signal.signal(s, on_stop)
        try:
            p.communicate(input=stdin_text, timeout=timeout)  # stdin write is covered by the deadline
            timed_out = False
        except BrokenPipeError:  # CLI closed stdin early: let it finish and report what it said
            p.wait(timeout=max(1, timeout - (time.time() - t0)))
            timed_out = False
        except subprocess.TimeoutExpired:
            kill_group(p)
            timed_out = True
    return timed_out, int(time.time() - t0)


def json_lines(path):
    out = []
    with open(path, encoding="utf-8", errors="replace") as f:
        for line in f:
            line = line.strip()
            if line.startswith("{"):
                try:
                    out.append(json.loads(line))
                except ValueError:
                    pass
    return out


def tree_fingerprint(wd):
    """Hash of the dirty state: status, unstaged + staged binary diffs and untracked file bytes.
    None when wd is not a git work tree (then no tamper check is possible)."""
    def git(*args):
        r = subprocess.run(["git", "-C", wd, *args], capture_output=True)
        if r.returncode != 0:
            raise OSError(r.stderr.decode(errors="replace"))
        return r.stdout
    try:
        h = hashlib.sha1()
        h.update(git("status", "--porcelain", "-uall", "-z"))
        h.update(git("diff", "--binary", "--no-textconv", "--no-ext-diff"))
        h.update(git("diff", "--cached", "--binary", "--no-textconv", "--no-ext-diff"))
        top = git("rev-parse", "--show-toplevel").decode().strip()
        for rel in sorted(filter(None, git("ls-files", "--others", "--exclude-standard", "-z", "--full-name",
                                           ":/").split(b"\0"))):
            h.update(rel)
            try:
                with open(os.path.join(top, rel.decode(errors="surrogateescape")), "rb") as f:
                    h.update(hashlib.sha1(f.read()).digest())
            except OSError:
                h.update(b"<unreadable>")
        return h.hexdigest()
    except OSError:
        return None


# ---------------------------------------------------------------- backends

def do_claude(m, wd, prompt, log, a):
    sess = a.resume or a.new_session
    cmd = ["claude", "-p", "--model", m, "--output-format", "json", "--add-dir", wd]
    cmd += ["--permission-mode", "plan"] if a.ro else ["--dangerously-skip-permissions"]
    if a.effort:
        cmd += ["--effort", a.effort]
    cmd += ["--resume", sess] if a.resume else ["--session-id", sess]
    env = os.environ.copy()
    if a.ctx_limit:
        env["CLAUDE_CODE_AUTO_COMPACT_WINDOW"] = str(max(100000, a.ctx_limit))
    timed_out, secs = run(cmd, wd, prompt, log, a.timeout, env=env)
    js = json_lines(log)
    r = js[-1] if js else {}
    text = str(r.get("result", ""))
    usage = r.get("usage", {}) or {}
    its = usage.get("iterations") or [usage]
    last = its[-1] if its else {}
    ctx = sum(last.get(k, 0) or 0 for k in ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"))
    ok = r.get("subtype") == "success" and not r.get("is_error")
    note = ""
    if r.get("permission_denials"):
        note = "denied:" + ",".join(sorted({d.get("tool_name", "?") for d in r["permission_denials"]}))
    status = "SUCCESS" if ok else "FAIL"
    return status, r.get("session_id") or sess, ctx, text, note, timed_out, secs


def codex_rollout_info(thread_id):
    files = glob.glob(os.path.expanduser(f"~/.codex/sessions/*/*/*/rollout-*-{thread_id}.jsonl"))
    if not files:
        return 0, ""
    ctx, note = 0, ""
    for ev in reversed(json_lines(max(files, key=os.path.getmtime))):
        p = ev.get("payload", ev)
        if p.get("type") == "token_count" and p.get("info"):
            ctx = (p["info"].get("last_token_usage") or {}).get("input_tokens", 0)
            rl = p.get("rate_limits") or {}
            pr, se = (rl.get("primary") or {}).get("used_percent"), (rl.get("secondary") or {}).get("used_percent")
            if pr is not None:
                note = f"codex-quota:{pr:.0f}%/5h,{(se or 0):.0f}%/wk"
            break
    return ctx, note


def do_codex(m, wd, prompt, log, a):
    last_file = log[:-4] + ".lastmsg"
    common = ["--json", "-m", m, "-o", last_file, "--skip-git-repo-check"]
    if a.ctx_limit:
        common += ["-c", f"model_auto_compact_token_limit={a.ctx_limit}"]
    if a.effort:
        common += ["-c", f'model_reasoning_effort="{a.effort}"']
    if a.resume:
        cmd = ["codex", "exec", "resume"] + common
        cmd += ["-c", 'sandbox_mode="read-only"'] if a.ro else ["--dangerously-bypass-approvals-and-sandbox"]
        cmd += [a.resume, "-"]
    else:
        cmd = ["codex", "exec"] + common + ["-C", wd]
        cmd += ["-s", "read-only"] if a.ro else ["--dangerously-bypass-approvals-and-sandbox"]
        cmd += ["-"]
    timed_out, secs = run(cmd, wd, prompt, log, a.timeout)
    js = json_lines(log)
    tid = a.resume or next((e.get("thread_id") for e in js if e.get("type") == "thread.started"), None)
    completed = any(e.get("type") == "turn.completed" for e in js)
    failed = any(e.get("type") in ("turn.failed", "error") for e in js)
    text = ""
    if os.path.exists(last_file):
        text = open(last_file, encoding="utf-8", errors="replace").read()
    else:
        msgs = [e["item"].get("text", "") for e in js
                if e.get("type") == "item.completed" and e.get("item", {}).get("type") == "agent_message"]
        text = msgs[-1] if msgs else ""
    ctx, note = codex_rollout_info(tid) if tid else (0, "")
    status = "SUCCESS" if completed and not failed else "FAIL"
    return status, tid or "-", ctx, text, note, timed_out, secs


def do_agy(m, wd, prompt, log, a):
    pt = max(60, a.timeout - 30)
    cmd = [AGY_BIN, "--dangerously-skip-permissions", "--model", m, "--add-dir", wd,
           "--output-format", "json", "--print-timeout", f"{pt}s"]
    if a.effort:
        cmd += ["--effort", a.effort]
    if a.resume:
        cmd += ["--conversation", a.resume]
    cmd += ["-p", prompt]  # -p takes the prompt as its value: must stay last
    before = tree_fingerprint(wd) if a.ro else None
    timed_out, secs = run(cmd, wd, None, log, a.timeout)
    js = json_lines(log)
    r = js[-1] if js else {}
    text = r.get("response", "") or ""
    note = ""
    status = "SUCCESS" if r.get("status") == "SUCCESS" and text.strip() else "FAIL"
    if r.get("denied_actions"):
        status, note = "DENIED", "denied:" + ",".join(d.get("action", "?") for d in r["denied_actions"])
    if a.ro and before is None:
        note = (note + " no-tamper-check(not a git tree)").strip()
    elif a.ro and tree_fingerprint(wd) != before:
        status, note = "TAMPER", (note + " worktree changed during read-only run").strip()
    return status, r.get("conversation_id") or a.resume or "-", (r.get("usage") or {}).get("input_tokens", 0), text, note, timed_out, secs


# ---------------------------------------------------------------- main

def write_status(run_dir, name, fields, backend, turn):
    with open(os.path.join(run_dir, f"{name}.status"), "w", encoding="utf-8") as f:
        f.write("\t".join(map(str, fields)) + f"\tbackend={backend}\tturn={turn}\n")
    if fields[1] != "RUNNING":
        try:
            turn_event(run_dir, name, turn, backend, fields[3], "end", status=fields[1],
                       result=fields[2], ctx=telemetry_int(fields[4]), secs=telemetry_int(fields[5]), note=fields[6])
        except (OSError, ValueError, TypeError) as e:
            print(f"warning: turn end telemetry: {e}", file=sys.stderr)
        if ACTIVE_TURN is not None:
            ACTIVE_TURN["ended"] = True


def show_status(run_dir):
    rows = sorted(glob.glob(os.path.join(run_dir, "*.status")))
    if not rows:
        print("(no agents yet)")
    for f in rows:
        print(open(f, encoding="utf-8").read().rstrip("\n"))


# ---------------------------------------------------------------- board files and read-only viewer

NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")
ACTIVE_TURN = None


def now_iso():
    return datetime.now().astimezone().isoformat(timespec="seconds")


def read_json(path):
    try:
        with open(path, encoding="utf-8") as f:
            value = json.load(f)
        return value if isinstance(value, dict) else None
    except (OSError, ValueError, TypeError, RecursionError):
        return None


def atomic_json(path, value):
    tmp = f"{path}.tmp-{os.getpid()}"
    try:
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(value, f, ensure_ascii=False)
            f.write("\n")
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


def telemetry_int(value):
    try:
        return int(value)
    except (ValueError, TypeError, OverflowError):
        return 0


def turn_event(run_dir, name, turn, backend, session, event, **extra):
    b, _, model = backend.partition(":")
    value = dict(agent=name, turn=turn, event=event, at=now_iso(), backend=b,
                 model=model or "-", session=session, **extra)
    # A single append write keeps independent runners' lines together.
    with open(os.path.join(run_dir, "turns.jsonl"), "a", encoding="utf-8") as f:
        f.write(json.dumps(value, ensure_ascii=False) + "\n")


def registry_dir():
    return os.path.realpath(os.environ.get("TM_REGISTRY_DIR") or os.path.expanduser("~/.terminal_manager/runs"))


def registry_entry(run_dir):
    for path in sorted(glob.glob(os.path.join(registry_dir(), "*.json"))):
        entry = read_json(path)
        if (entry and entry.get("run_dir") == run_dir
                and os.path.basename(path) == str(entry.get("run_id")) + ".json"):
            return path, entry
    return None, {}


def status_info(path):
    try:
        with open(path, encoding="utf-8") as f:
            cols = f.read().rstrip("\r\n").split("\t")
        if len(cols) < 8:
            return None
        extras = {}
        while len(cols) > 7 and re.match(r"^(backend|turn)=", cols[-1]):
            key, value = cols.pop().split("=", 1)
            extras[key] = value
        turn = int(extras["turn"]) if "turn" in extras else None
        return dict(status=cols[1], result=cols[2], session=cols[3], ctx=cols[4],
                    secs=cols[5], note=cols[6], head="\t".join(cols[7:]),
                    backend=extras.get("backend", "-"), turn=turn)
    except (OSError, ValueError, IndexError):
        return None


def latest_turn(run_dir, name):
    status = status_info(os.path.join(run_dir, name + ".status"))
    if status and status["turn"] is not None:
        return status["turn"]
    return max((int(m.group(1)) for path in glob.glob(os.path.join(run_dir, name + ".*.log"))
                for m in [re.fullmatch(re.escape(name) + r"\.(\d+)\.log", os.path.basename(path))]
                if m), default=0)


def validate_board(path):
    board = read_json(path)
    if not board or not isinstance(board.get("units"), list):
        return "expected an object with a units array"
    if not isinstance(board.get("version"), int):
        return "expected an integer version"
    for key in ("title", "goal"):
        if not isinstance(board.get(key), str):
            return f"expected a string {key}"
    if not isinstance(board.get("waves"), list):
        return "expected a waves array"
    for wave in board["waves"]:
        if (not isinstance(wave, dict) or not isinstance(wave.get("id"), str)
                or not isinstance(wave.get("label"), str) or not isinstance(wave.get("units"), list)
                or not all(isinstance(u, str) for u in wave["units"])):
            return "invalid wave"
    ids = set()
    for unit in board["units"]:
        if (not isinstance(unit, dict) or not isinstance(unit.get("id"), str)
                or not isinstance(unit.get("agent"), str) or not NAME_RE.fullmatch(unit["agent"])):
            return "each unit needs id and a valid agent"
        if unit["id"] in ids:
            return "duplicate unit id"
        ids.add(unit["id"])
        for key, choices in (("effort", (None, "low", "medium", "high", "xhigh", "max")),
                             ("mode", ("rw", "ro")), ("isolation", ("shared", "worktree")),
                             ("size", ("S", "M", "L")), ("risk", ("low", "med", "high"))):
            if key in unit and unit[key] not in choices:
                return f"invalid unit {key}"
        for key in ("title", "model"):
            if key in unit and not isinstance(unit[key], str):
                return f"invalid unit {key}"
        if "deps" in unit and (not isinstance(unit["deps"], list)
                               or not all(isinstance(d, str) for d in unit["deps"])):
            return "invalid unit deps"
    return None


def board_command(command):
    ap = argparse.ArgumentParser(prog=f"{sys.argv[0]} {command}")
    ap.add_argument("run_dir")
    if command == "register":
        ap.add_argument("--repo", required=True)
        ap.add_argument("--title", required=True)
        ap.add_argument("--plan")
        ap.add_argument("--manager-pid", type=int)
    elif command in ("verdict", "watch"):
        ap.add_argument("agent")
        if command == "verdict":
            ap.add_argument("verdict", choices=["ok", "reject"])
            ap.add_argument("reason", nargs="?", default="")
    else:
        ap.add_argument("--gate", choices=["pass", "fail"])
        ap.add_argument("--review")
        ap.add_argument("--note")
    a = ap.parse_args(sys.argv[2:])
    rd = os.path.realpath(a.run_dir)
    if command in ("verdict", "watch") and not NAME_RE.fullmatch(a.agent):
        ap.error("invalid agent name")
    if command == "register" and not os.path.isdir(a.repo):
        ap.error("--repo must be an existing directory")
    if command == "register" and a.manager_pid is not None and a.manager_pid <= 0:
        ap.error("--manager-pid must be positive")
    if command == "watch" and not os.path.isdir(rd):
        ap.error("RUN_DIR does not exist")
    try:
        path, entry = registry_entry(rd)
        if command == "register":
            os.makedirs(rd, exist_ok=True)
            os.makedirs(registry_dir(), mode=0o700, exist_ok=True)
            board_path = os.path.join(rd, "board.json")
            if os.path.exists(board_path):
                warning = validate_board(board_path)
                if warning:
                    print("warning: board.json: " + warning, file=sys.stderr)
            if not entry:
                title = a.title.translate(str.maketrans("ıİşŞğĞüÜöÖçÇ", "iIsSgGuUoOcC"))
                title = "".join(c for c in unicodedata.normalize("NFKD", title) if not unicodedata.combining(c))
                slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:40].rstrip("-") or "run"
                base = slug + "-" + datetime.now().strftime("%Y%m%d")
                run_id, n = base, 2
                while os.path.exists(os.path.join(registry_dir(), run_id + ".json")):
                    run_id, n = f"{base}-{n}", n + 1
                path = os.path.join(registry_dir(), run_id + ".json")
                entry = dict(version=1, run_id=run_id, started_at=now_iso(), ended_at=None, manager_pid=None)
            entry.update(title=a.title, repo=os.path.realpath(a.repo), run_dir=rd,
                         plan_file=os.path.realpath(a.plan) if a.plan else None,
                         claude_config_dir=os.path.realpath(os.environ.get("CLAUDE_CONFIG_DIR") or os.path.expanduser("~/.claude")),
                         runner=os.path.realpath(__file__))
            # Git Bash $PPID is an MSYS pid, not a Windows pid: the board would call every run stale
            if a.manager_pid is not None and not WINDOWS:
                entry["manager_pid"] = a.manager_pid
            terminal_id = os.environ.get("AGENTDECK_TERMINAL_ID", "")
            if re.fullmatch(r"[A-Za-z0-9-]{1,64}", terminal_id):
                entry["terminal_id"] = terminal_id
            else:
                entry.setdefault("terminal_id", None)
            atomic_json(path, entry)
            print(entry["run_id"])
        elif command == "verdict":
            board = read_json(os.path.join(rd, "board.json")) or {}
            units = board.get("units", [])
            listed = isinstance(units, list) and any(isinstance(u, dict) and u.get("agent") == a.agent for u in units)
            if not os.path.exists(os.path.join(rd, a.agent + ".status")) and not listed:
                ap.error("agent has no status and is not listed in board.json")
            value = dict(version=1, verdict=a.verdict, reason=a.reason, at=now_iso(), turn=latest_turn(rd, a.agent))
            atomic_json(os.path.join(rd, a.agent + ".verdict"), value)
            print(json.dumps(value, ensure_ascii=False))
        elif command == "finish":
            value = dict(version=1, ended_at=now_iso(), gate=a.gate, review=a.review, note=a.note)
            summary = os.path.join(rd, "summary.json")
            atomic_json(summary, value)
            if path:
                entry["ended_at"] = value["ended_at"]
                atomic_json(path, entry)
            else:
                print("warning: no registry entry for RUN_DIR", file=sys.stderr)
            if any((status_info(p) or {}).get("status") == "RUNNING" for p in glob.glob(os.path.join(rd, "*.status"))):
                print("warning: agents still RUNNING", file=sys.stderr)
            print(summary)
        else:
            watch(rd, a.agent, entry, path)
    except OSError as e:
        print(str(e), file=sys.stderr)
        return 1
    return 0


def tail_records(path):
    """Bounded JSONL read; retain byte positions to follow without replaying old events."""
    try:
        with open(path, "rb") as f:
            stat = os.fstat(f.fileno())
            start = max(0, stat.st_size - 16384)
            f.seek(start)
            data = f.read(16384)
        offset = start
        lines = data.splitlines(keepends=True)
        if start and lines:
            offset += len(lines.pop(0))
        out = []
        for line in lines:
            offset += len(line)
            if not line.endswith(b"\n"):
                continue
            try:
                value = json.loads(line)
                if isinstance(value, dict):
                    out.append(((stat.st_ino, offset), value))
            except (ValueError, UnicodeError, RecursionError):
                pass
        return out
    except OSError:
        return []


def short_text(value, limit=80):
    text = " ".join(str(value).splitlines()[0].split()) if value else ""
    return text if len(text) <= limit else text[:limit - 1] + "…"


def action_event(ev, backend, repo):
    """Unknown or partially written event shapes are simply absent this round."""
    def path_arg(value):
        if not isinstance(value, str):
            return ""
        for root, prefix in ((repo, ""), (os.path.expanduser("~"), "~/")):
            if root and value.startswith(root.rstrip("/") + "/"):
                return prefix + value[len(root.rstrip("/")) + 1:]
        return value
    try:
        at = ev.get("timestamp")
        if backend == "claude":
            if ev.get("type") != "assistant" or ev.get("isSidechain") is True:
                return None
            content = ev.get("message", {}).get("content")
            if not isinstance(content, list):
                return None
            for item in reversed(content):
                if item.get("type") == "text" and isinstance(item.get("text"), str) and item["text"].strip():
                    return "»", short_text(item["text"], 120), at
                if item.get("type") != "tool_use":
                    continue
                tool, args = item.get("name"), item.get("input", {})
                if not isinstance(tool, str) or not isinstance(args, dict):
                    continue
                keys = {"Bash": "command", "Read": "file_path", "Edit": "file_path", "Write": "file_path",
                        "Agent": "description", "Skill": "skill", "WebSearch": "query", "ToolSearch": "query",
                        "TaskStop": "task_id", "Grep": "pattern", "Glob": "pattern", "NotebookEdit": "notebook_path",
                        "WebFetch": "url"}
                key = keys.get(tool)
                if tool == "AskUserQuestion":
                    arg = ""
                elif key:
                    arg = args.get(key, "")
                else:
                    key = next((k for k in ("file_path", "notebook_path", "path", "command", "pattern", "query", "url", "description", "skill")
                                if isinstance(args.get(k), str)), None)
                    arg = args.get(key, "")
                if key in ("file_path", "notebook_path", "path"):
                    arg = path_arg(arg)
                return "·", short_text(tool + " " + short_text(arg, 10000)), at
        elif backend == "codex" and ev.get("type") in ("item.started", "item.completed"):
            item = ev.get("item", {})
            kind = item.get("type")
            if kind == "agent_message" and isinstance(item.get("text"), str) and item["text"].strip():
                return "»", short_text(item["text"], 120), None
            if kind == "command_execution":
                cmd = item.get("command", "")
                match = re.fullmatch(r"/bin/(?:ba|z)?sh -lc (['\"])(.*)\1", cmd, re.S)
                cmd = match.group(2).replace('\\"', '"') if match else cmd
                text = "Bash " + short_text(cmd, 10000)
            elif kind == "file_change" and item.get("changes"):
                changes = item["changes"]
                text = "Edit " + path_arg(changes[0].get("path", ""))
                if len(changes) > 1:
                    text += f" +{len(changes) - 1}"
            elif kind == "mcp_tool_call":
                text = item["server"] + "/" + item["tool"]
            elif kind == "web_search":
                text = "WebSearch " + item.get("query", "")
            else:
                return None
            return "·", short_text(text), None
    except (TypeError, AttributeError, KeyError, IndexError, ValueError):
        return None
    return None


def watch(rd, name, entry, registry_path=None):
    stopped = False
    def stop(_signum, _frame):
        nonlocal stopped
        stopped = True
    old_handlers = {s: signal.signal(s, stop) for s in STOP_SIGNALS}
    use_color = sys.stdout.isatty() and not os.environ.get("NO_COLOR")
    def emit(glyph, text, at=None, color=None):
        try:
            stamp = datetime.fromisoformat(at.replace("Z", "+00:00")).astimezone().strftime("%H:%M:%S") if at else time.strftime("%H:%M:%S")
        except (ValueError, TypeError, AttributeError):
            stamp = time.strftime("%H:%M:%S")
        body = f"{glyph} {text}"
        if use_color:
            stamp = f"\033[2m{stamp}\033[0m"
            color = color or {"▶": "36", "»": "2", "=": "1", "✔": "32", "✖": "31", "…": "2", "◆": "2"}.get(glyph)
            if color:
                body = f"\033[{color}m{body}\033[0m"
        print(f"{stamp} {body}", flush=True)
    print(f"terminal_manager watch · {entry.get('title') or os.path.basename(rd)} · {name}", flush=True)
    status, waiting, verdict = None, False, None
    seen_start, seen_end, source_marks = set(), set(), {}
    source_stats, source_cache, transcript_paths = {}, {}, {}
    def file_mark(path):
        try:
            st = os.stat(path)
            return st.st_ino, st.st_mtime_ns, st.st_size
        except (OSError, TypeError):
            return None
    registry_mark = file_mark(registry_path)
    def records(path):
        try:
            st = os.stat(path)
            mark = (st.st_ino, st.st_mtime_ns, st.st_size)
        except OSError:
            return []
        if source_stats.get(path) != mark:
            source_cache[path] = tail_records(path)
            source_stats[path] = mark
        return source_cache.get(path, [])
    try:
        while not stopped:
            mark = file_mark(registry_path)
            if mark != registry_mark:
                latest = read_json(registry_path) if registry_path else None
                if latest and latest.get("run_dir") == rd:
                    entry = latest
                registry_mark = mark
            status = status_info(os.path.join(rd, name + ".status")) or status
            turns = [e for _, e in records(os.path.join(rd, "turns.jsonl"))
                     if e.get("agent") == name and isinstance(e.get("turn"), int)
                     and e.get("event") in ("start", "end")
                     and all(isinstance(e.get(k, "-"), str) for k in
                             ("backend", "model", "session", "status", "result", "note"))]
            starts = [e for e in turns if e.get("event") == "start" and isinstance(e.get("turn"), int)]
            turn = max([status.get("turn") or 0 if status else 0] + [e["turn"] for e in starts])
            start = next((e for e in reversed(starts) if e["turn"] == turn), None)
            active_status = status if status and (status.get("turn") in (None, turn)) else None
            if turn or active_status:
                backend = (active_status or {}).get("backend", "-")
                session = (active_status or {}).get("session", "-")
                if start:
                    backend = start.get("backend", "-") + ":" + start.get("model", "-")
                    session = start.get("session", session) if session == "-" else session
                if turn not in seen_start:
                    emit("▶", f"turn {turn} · {backend}" + (f" · session {session[:8]}" if session != "-" else ""), (start or {}).get("at"))
                    seen_start.add(turn)
                b = backend.split(":", 1)[0]
                source = None
                if b == "codex":
                    source = os.path.join(rd, f"{name}.{turn}.log")
                elif b == "claude" and session != "-" and re.fullmatch(r"[A-Za-z0-9_-]+", session):
                    config = entry.get("claude_config_dir") or os.path.realpath(os.environ.get("CLAUDE_CONFIG_DIR") or os.path.expanduser("~/.claude"))
                    key = (config, session)
                    source = transcript_paths.get(key)
                    if source is None:
                        matches = glob.glob(os.path.join(config, "projects", "*", session + ".jsonl"))
                        try:
                            source = max(matches, key=os.path.getmtime) if matches else None
                        except OSError:
                            pass
                        if source:
                            transcript_paths[key] = source
                if source:
                    items = records(source)
                    mark_key = (turn, source)
                    last = source_marks.get(mark_key)
                    if last and source_stats[source][2] < last[1]:
                        last = None
                    actions = [(pos, action_event(e, b, entry.get("repo"))) for pos, e in items
                               if last is None or pos[0] != last[0] or pos[1] > last[1]]
                    actions = [(pos, ev) for pos, ev in actions if ev]
                    if b == "claude" and start:
                        def in_turn(action):
                            try:
                                return (datetime.fromisoformat(action[2].replace("Z", "+00:00")) >=
                                        datetime.fromisoformat(start["at"].replace("Z", "+00:00")))
                            except (TypeError, ValueError, AttributeError, KeyError):
                                return True
                        actions = [(pos, ev) for pos, ev in actions if in_turn(ev)]
                    for _, action in (actions[-20:] if last is None else actions):
                        emit(*action)
                    if items:
                        source_marks[mark_key] = items[-1][0]
                end = next((e for e in reversed(turns) if e.get("event") == "end" and e.get("turn") == turn), None)
                final = active_status if active_status and active_status["status"] != "RUNNING" else end
                if final and turn not in seen_end:
                    color = ("32" if final.get("status") == "SUCCESS" and final.get("result") == "DONE"
                             else "33" if final.get("result") in ("PARTIAL", "BLOCKED", "-") else "31")
                    emit("■", f"turn {turn} {final.get('status', '-')} {final.get('result', '-')} · {final.get('secs', '-')}s · ctx {final.get('ctx', '-')}"
                         + (" · " + final["note"] if final.get("note") not in (None, "", "-") else ""), (end or {}).get("at"), color)
                    emit("=", f"RESULT {final.get('result', '-')}: {short_text((active_status or {}).get('head', ''), 240)}", (end or {}).get("at"))
                    seen_end.add(turn)
            elif not waiting:
                emit("…", f"waiting for {name} to start")
                waiting = True
            value = read_json(os.path.join(rd, name + ".verdict"))
            if value and value != verdict and value.get("verdict") in ("ok", "reject"):
                emit("✔" if value["verdict"] == "ok" else "✖", f"verdict {value['verdict']} · {short_text(value.get('reason', ''), 240)}", value.get("at"))
                verdict = value
            if (entry.get("ended_at") or os.path.exists(os.path.join(rd, "summary.json"))) and (status or {}).get("status") != "RUNNING":
                emit("◆", "run finished")
                break
            time.sleep(1)
    finally:
        for s, handler in old_handlers.items():
            signal.signal(s, handler)


def recorded_ctx(rd, name):
    """Latest known numeric context, retaining it across a blocked resume."""
    info = status_info(os.path.join(rd, name + ".status")) or {}
    candidates = []
    try:
        candidates = [e for e in json_lines(os.path.join(rd, "turns.jsonl"))
                      if e.get("agent") == name and e.get("event") == "end"]
    except OSError:
        pass
    if info:
        candidates.append(info)
    for item in reversed(candidates):
        try:
            return int(item["ctx"])
        except (KeyError, TypeError, ValueError):
            pass
    return 0


def show_brief(rd, name):
    path = os.path.join(rd, name)
    print(open(path + ".status", encoding="utf-8").read().rstrip())
    try:
        lines = open(path + ".last", encoding="utf-8", errors="replace").read().splitlines()
    except FileNotFoundError:
        return
    # Reserve space for the final occurrence of each contract footer.
    footers = {}
    for i, line in enumerate(lines):
        match = re.match(r"^\s*\**(RESULT|FILES|NOTES)\**\s*:", line, re.I)
        if match:
            footers[match.group(1).upper()] = i
    selected = sorted(footers.values())
    budget = 2500 - max(0, len(selected) - 1)
    output = {i: lines[i][:max(0, budget // max(1, len(selected)))] for i in selected}
    used = sum(len(v) for v in output.values()) + max(0, len(output)-1)
    for i, line in enumerate(lines):
        if i in output or len(output) >= 25:
            continue
        room = 2500 - used - (1 if output else 0)
        if room <= 0:
            break
        output[i] = line[:room]
        used += len(output[i]) + (1 if len(output) > 1 else 0)
    if output:
        print("\n".join(output[i] for i in sorted(output)))


def main():
    global ACTIVE_TURN
    if len(sys.argv) >= 2 and sys.argv[1] in ("register", "verdict", "finish", "watch"):
        sys.exit(board_command(sys.argv[1]))
    if len(sys.argv) >= 2 and sys.argv[1] == "status":
        show_status(sys.argv[2] if len(sys.argv) > 2 else ".")
        return
    if len(sys.argv) >= 2 and sys.argv[1] == "brief":
        bp = argparse.ArgumentParser()
        bp.add_argument("run_dir")
        bp.add_argument("agent")
        b = bp.parse_args(sys.argv[2:])
        show_brief(b.run_dir, b.agent)
        return
    ap = argparse.ArgumentParser()
    ap.add_argument("name")
    ap.add_argument("model")
    ap.add_argument("workdir")
    ap.add_argument("prompt_file")
    continuity = ap.add_mutually_exclusive_group()
    continuity.add_argument("--resume")
    continuity.add_argument("--continue-from", metavar="OLD_AGENT")
    ap.add_argument("--force-resume", action="store_true")
    ap.add_argument("--ctx-limit", type=int, default=os.environ.get("TM_CTX_LIMIT", "120000"))
    ap.add_argument("--ro", action="store_true", help="read-only agent (reviewer, researcher, scout)")
    ap.add_argument("--effort", choices=["low", "medium", "high", "xhigh", "max"])
    ap.add_argument("--timeout", type=int, default=1800)
    ap.add_argument("--run-dir")
    a = ap.parse_args()

    if a.ctx_limit < 0:
        ap.error("--ctx-limit must be nonnegative")
    wd = os.path.abspath(a.workdir)
    run_dir = os.path.abspath(a.run_dir or os.path.dirname(os.path.abspath(a.prompt_file)))
    os.makedirs(run_dir, exist_ok=True)
    if a.continue_from and (a.continue_from == a.name or
            glob.glob(os.path.join(run_dir, a.name + ".status")) or
            glob.glob(os.path.join(run_dir, a.name + ".*.log"))):
        ap.error("--continue-from requires a new agent name")
    turns = [int(m.group(1)) for f in glob.glob(os.path.join(run_dir, f"{a.name}.*.log"))
             for m in [re.fullmatch(re.escape(a.name) + r"\.(\d+)\.log", os.path.basename(f))] if m]
    turn = max(turns, default=0) + 1
    log = os.path.join(run_dir, f"{a.name}.{turn}.log")
    try:
        prompt = open(a.prompt_file, encoding="utf-8").read()
        if a.continue_from:
            old = os.path.join(run_dir, a.continue_from)
            original = open(old + ".prompt.md", encoding="utf-8").read()
            handoff_path = old + ".handoff.md"
            handoff = (open(handoff_path, encoding="utf-8").read() if os.path.exists(handoff_path)
                       else open(old + ".last", encoding="utf-8").read()[:6000])
            prompt = ("Original brief:\n" + original + "\n\nHandoff:\n" + handoff +
                      "\n\nNew instruction:\n" + prompt +
                      "\nCheck the state on disk first; do not redo finished work.\n")
        if not a.resume:
            with open(os.path.join(run_dir, a.name + ".prompt.md"), "w", encoding="utf-8") as saved:
                saved.write(prompt)
    except OSError as e:
        write_status(run_dir, a.name, [a.name, "FAIL", "-", a.resume or "-", 0, 0, f"prompt unreadable: {e}", "-"], "-", turn)
        print(f"{a.name}\tFAIL\t-\t{a.resume or '-'}\t0\t0\tprompt unreadable: {e}\t-")
        sys.exit(2)
    if a.ro:
        prompt = RO_PREAMBLE + prompt

    backend, m = backend_of(a.model)
    previous_ctx = recorded_ctx(run_dir, a.name)
    if a.resume and a.ctx_limit and previous_ctx > a.ctx_limit and not a.force_resume:
        fields = [a.name, "CTXFULL", "-", a.resume, previous_ctx, 0,
                  "context limit exceeded; use --continue-from " + a.name, "resume blocked"]
        write_status(run_dir, a.name, fields, f"{backend}:{m}", turn)
        print("\t".join(map(str, fields)))
        return
    fn = {"claude": do_claude, "codex": do_codex, "agy": do_agy}[backend]
    a.new_session = str(uuid.uuid4())  # claude only: pre-assigned so even a killed run can be resumed
    known_sess = a.resume or (a.new_session if backend == "claude" else "-")
    status_file = os.path.join(run_dir, f"{a.name}.status")
    with open(status_file, "w", encoding="utf-8") as f:
        f.write("\t".join([a.name, "RUNNING", "-", known_sess, "-", "-", "-",
                           f"started {time.strftime('%H:%M:%S')}, log {log}",
                           f"backend={backend}:{m}", f"turn={turn}"]) + "\n")
    ACTIVE_TURN = dict(run_dir=run_dir, name=a.name, turn=turn, backend=f"{backend}:{m}",
                       session=known_sess, t0=time.time(), ended=False)
    def on_stop(signum, _frame):
        raise Stopped(signum)
    for sig in STOP_SIGNALS:
        signal.signal(sig, on_stop)
    try:
        turn_event(run_dir, a.name, turn, f"{backend}:{m}", known_sess, "start", pid=os.getpid())
    except (OSError, ValueError, TypeError) as e:
        print(f"warning: turn start telemetry: {e}", file=sys.stderr)
    t0 = time.time()
    stopped = None
    before_rw = None if a.ro else tree_fingerprint(wd)  # writers: detect a "DONE" that changed nothing
    try:
        status, sess, ctx, text, note, timed_out, secs = fn(m, wd, prompt, log, a)
    except FileNotFoundError as e:
        status, sess, ctx, text, note, timed_out, secs = "FAIL", known_sess, 0, "", f"missing binary: {e.filename}", False, 0
    except Stopped as e:
        stopped = e.args[0]
        status, sess, ctx, text, note, timed_out, secs = "STOPPED", known_sess, 0, "", "stopped by manager", False, int(time.time() - t0)
    except Exception as e:  # runner bug or unexpected CLI behaviour: report it, don't leave RUNNING behind
        status, sess, ctx, text, note, timed_out, secs = "FAIL", known_sess, 0, "", f"runner error: {type(e).__name__}: {e}", False, int(time.time() - t0)

    raw = open(log, encoding="utf-8", errors="replace").read() if os.path.exists(log) else ""
    if timed_out:
        status = "TIMEOUT"
    elif status == "FAIL" and QUOTA_RE.search(raw[-20000:]):  # never masks DENIED/TAMPER/STOPPED
        status = "QUOTA"
    if before_rw is not None and status == "SUCCESS" and tree_fingerprint(wd) == before_rw:
        note = (("" if note in ("", "-") else note + " ") + "tree-unchanged").strip()
    mres = RESULT_RE.findall(text)
    result = mres[-1].upper() if mres else "-"

    with open(os.path.join(run_dir, f"{a.name}.last"), "w", encoding="utf-8") as f:
        f.write(text)
    head = " ".join(text.split())[:240] or ("see " + log)
    line = "\t".join(map(str, [a.name, status, result, sess, ctx, secs, note or "-", head]))
    write_status(run_dir, a.name, line.split("\t"), f"{backend}:{m}", turn)
    print(line)
    if stopped:
        sys.exit(128 + stopped)


if __name__ == "__main__":
    try:
        main()
    except (Exception, KeyboardInterrupt) as e:
        active = ACTIVE_TURN
        if active is None or active["ended"]:
            raise
        stopped = isinstance(e, (Stopped, KeyboardInterrupt))
        status = "STOPPED" if stopped else "FAIL"
        note = "stopped by manager" if stopped else f"runner error: {type(e).__name__}: {e}"
        fields = [active["name"], status, "-", active["session"], 0,
                  int(time.time() - active["t0"]), note, "-"]
        write_status(active["run_dir"], active["name"], fields, active["backend"], active["turn"])
        print("\t".join(map(str, fields)))
        sys.exit(128 + (e.args[0] if isinstance(e, Stopped) else signal.SIGINT) if stopped else 1)
