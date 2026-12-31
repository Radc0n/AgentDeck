# Roster: backends, models, tiers

Models change. This list is as of 2026-12. Check that the model exists before assigning it:
- agy: `agy models`
- codex: `python3 -c "import json;[print(m['slug'],m.get('visibility'),m['description']) for m in json.load(open('$HOME/.codex/models_cache.json'))['models']]"`
- claude: aliases `opus`, `sonnet`, `haiku`, `fable`, or full IDs (`claude-opus-5-5`, …)

Available Gemini 4 families: `gemini-4-neon-{low,medium,high,xhigh}`, `gemini-4-carbon-{low,medium,high}`, `gemini-4-hydrogen-{low,medium,high,xhigh}`.

## Model spec for run_agent.py

| Spec | Runs |
|---|---|
| `opus`, `sonnet`, `haiku`, `fable`, `claude-*`, `claude:<m>` | Claude Code `claude -p` |
| `gpt-*`, `codex:<m>` | Codex `codex exec --json` |
| `gemini-*`, `agy:<m>` | Antigravity `agy -p` (e.g. `agy:claude-opus-5-5-high` = Claude on the Antigravity quota) |

Effort: `--effort low|medium|high|xhigh|max` (claude `--effort`, codex `model_reasoning_effort`, agy `--effort`). agy model names already carry a level (`-low/-medium/-high`), so add `--effort` there only on purpose.

## Tiers (decide model choice and brief detail)

| Tier | Claude | Codex | Antigravity | Use for | Brief style |
|---|---|---|---|---|---|
| **Top** | `opus` / `claude-opus-5-5`, `fable` | `gpt-6-astra`, `gpt-6.1-sol` @high/xhigh | `gemini-4-neon-high`, `agy:claude-opus-5-5-high` | Architecture, ambiguous specs, cross-cutting refactors, subtle bugs, critical path, final review, high-quality Turkish prose | **lean**: what, where, acceptance. Don't over-explain. |
| **Mid** | `sonnet` | `gpt-6.1-sol` @medium, `gpt-6.1-terra` | `gemini-4-neon-medium`, `agy:claude-sonnet-5-5-medium` | Standard feature work, tests, focused reviews, research synthesis | **standard**: paths, names, a Why line, a pattern to mirror when it isn't obvious. |
| **Fast** | `haiku` | `gpt-6-luna` @low/medium | `gemini-3.8-flash-low/medium` | Mechanical edits, bulk renames, boilerplate, format conversions, simple sweeps, first-pass scouting | **detailed**: exact signatures, strings, cases, order. Write down whatever you would "just know". |

## Strengths and character (rules of thumb, override with evidence)

- **Claude (claude -p)**: best at following nuanced house rules and project conventions, careful multi-file edits, natural Turkish writing, judgment calls. Loads CLAUDE.md, hooks and MCP (slower start, but project-aware). Has WebSearch/WebFetch for research. `--permission-mode plan` is a real read-only mode (it still runs read-only shell like `git diff`, grep, cat).
- **Codex (codex exec)**: strong, precise coder, good at algorithmic/debugging work, terse. Excellent **independent reviewer** of Claude-written code (different family). `-s read-only` is an enforced sandbox. It reads AGENTS.md, not CLAUDE.md or your memory, so house rules must be in the brief. Reports quota use in every run's note.
- **Antigravity (agy)**: Gemini has a very large context: whole-repo reading, long documents, broad research and comparisons. Flash is cheap and fast for bulk. It can also run Claude/GPT-OSS models on Antigravity's own quota, which lets you spread load when the Claude Code or Codex quota is tight. **No enforced read-only mode** (see quirks): prefer codex for reviewers; isolate agy reviews.
- **In-process Agent tool** (Explore / general-purpose / Plan): no CLI cold start, and the result lands in *your* context. Use it for quick read-only lookups and searches, not for real implementation work.

## Default staffing patterns

| Need | First choice | Alternative |
|---|---|---|
| Hard implementation / critical path | `opus` (effort high) | `codex:gpt-6.1-sol --effort high` |
| Standard implementation | `sonnet` | `gpt-6.1-sol` medium, `gemini-4-neon-medium` |
| Mechanical bulk | `haiku` | `gpt-6-luna` low, `gemini-3.8-flash-low` |
| Review of Claude-written code | `codex:gpt-6.1-sol --ro --effort high` | `gemini-4-neon-high` (agy, see quirks) |
| Review of Codex/Gemini-written code | agy Gemini for Codex; codex for Gemini (`--ro`) | `sonnet --ro` when cross-family review requires it |
| Whole-codebase scout / long-doc digest | `gemini-4-neon-medium` (agy) | Explore subagent (quick), `sonnet --ro` |
| Web research with sources | `sonnet` / `opus` (WebSearch) | agy Gemini |
| Fact/source verification of a text | a family different from the writer, `--ro`, effort high | — |
| Turkish prose / academic text | `opus` | `sonnet` |

## CLI quirks (run_agent.py already handles them; know them for debugging)

- agy: the runner resolves `agy` on PATH; a shell alias of the same name is not used.
- agy: `-p <prompt>` must be the last argument, and `--add-dir <repo>` is mandatory (without it agy writes into its scratch dir). Without `--dangerously-skip-permissions`, any write request is auto-denied and the turn ends with an empty response. `--mode plan` makes it try to write a plan file. So agy read-only = skip-permissions + read-only preamble + a git fingerprint check before and after (status `TAMPER` if the tree changed). That check is only reliable when no writer runs in the same tree at the same time.
- codex: `exec resume` has no `-C`/`-s` (the runner runs it in the workdir and uses `-c sandbox_mode="read-only"`), and it **must get `-m` again**, otherwise it falls back to the default model. Real context size and quota live in `~/.codex/sessions/YYYY/MM/DD/rollout-*-<thread>.jsonl` (`token_count` events); the runner reads them.
- claude: the runner pre-assigns `--session-id`, so even a run killed by timeout can be resumed. The prompt goes on stdin. Resume with `--resume <id>`, never `-c`.
- macOS has no `timeout` command: the runner enforces timeouts itself (it kills the process group).
- `-c` / `--continue` / `--last` exist on all three CLIs and all resume the *most recent* session globally. Never use them in a multi-agent run.
