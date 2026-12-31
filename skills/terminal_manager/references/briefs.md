# Briefs

Every brief stands on its own: the agent sees nothing but this text and the repository. It doesn't see your conversation, your memory, the plan file or the other agents' briefs. Repeat any fact it needs. Detail follows the model's tier (roster.md): lean for top, standard for mid, detailed for fast.

Write briefs in English (more reliable across all backends). User-facing strings and documents follow the project's language: say so explicitly ("All UI strings / the text you write must be in Turkish").

## Skeleton (all roles)

```
You are <role> on a team of agents working in <repo abs path>. A manager coordinates the team and will verify your work.

## Goal of the whole task
<1–2 lines, so the agent understands why its unit exists>

## Your unit: <title>
<outcome: what must exist / behave when you are done>

Context:
- <stack, conventions, key files; lean ≤5 lines>
- <contract you must follow, verbatim or by path: "Types in src/types/order.ts are fixed; do not change them.">

Write-set (the only files you may change): <paths/globs>   ← writers only
Inputs: <files/reports to read first>
Accept:
- <1–3 checkable criteria>
Don't touch: <tempting neighbours, hotspots owned by others>

## House rules
- <injected from Phase 0>

<footer: writer or read-only, below>
```

## Footer: writers (append verbatim, filling in the write-set)

```
Rules:
- You have full read/write access to <repo> and can run shell commands. Make the changes yourself with your file tools. Never reply with code for someone else to paste.
- Do only this unit. Change only files in your write-set: <write-set>. If a change outside it is strictly required (an import or wiring line), make the smallest possible one and report it under NOTES.
- Other agents may be working in this repository right now. Never revert, reformat or "clean up" files outside your write-set. Never run git checkout, reset, restore, stash, clean, commit or push.
- Do not run full builds, full test suites or repo-wide formatters/linters. <If allowed: "You may run: <targeted cmd>".>
- Do not spawn subagents. Do not install or upgrade dependencies unless this brief says so.
- Follow the existing code style. No debug prints or leftover TODOs.
- If something is ambiguous, pick the option closest to the existing code and say so. If you are truly blocked, stop and explain why instead of guessing.
- Keep the final message at most 25 lines; put details in RUN_DIR/<agent>.report.md (included in your write-set).
- After each finished item, update RUN_DIR/<agent>.handoff.md (included in your write-set), max 40 lines: done, open, decisions, next step.
- End your reply with exactly these three lines:
RESULT: DONE | PARTIAL | BLOCKED
FILES: <comma-separated paths you changed, or none>
NOTES: <decisions, deviations, out-of-set edits, open questions; one or two lines>
```

## Footer: read-only agents (scout, researcher, reviewer, verifier)

```
Rules:
- Read-only: do not create, modify or delete files. Everything you produce goes in your reply.
- Be concrete: cite file:line (code) or a source URL/title (research) for every claim. Say "unknown" instead of guessing; never invent facts, numbers, sources or APIs.
- Do not spawn subagents.
- Keep the final summary at most 25 lines. If details are needed, keep the entire read-only reply at most 60 lines; do not write a report file.
- End your reply with:
RESULT: DONE | PARTIAL | BLOCKED
FILES: none
NOTES: <decisions, open questions>
```

## Role bodies (put these in the "Your unit" part)

**Scout**: "Map <area> for planning. Report: relevant files with one-line roles; the entry points and the data flow for <feature>; existing patterns to mirror (file:function); the gate commands that exist; risks or hotspots. Be compact, max ~60 lines."

**Researcher**: "Answer: <precise questions>. For each: the answer, confidence (high/med/low), sources (URL + title + date). Separate established facts from opinions. Prefer primary sources." (Claude or agy; they have web access.)

**Contract author**: "Write only the interface: <types/signatures/schema/outline> in <file>. No implementation. Every exported item gets a one-line doc comment. Downstream agents will build against this without asking you." (A wave-0 agent, fast tier is fine for a small contract.)

**Implementer**: the skeleton plus a concrete Do list at the tier's detail. For fast tiers: exact signatures, strings, edge cases (empty/error/loading), import sources, a pattern to mirror.

**Test writer**: "Write tests for <behavior> in <test file(s)> following <existing test file> conventions. Cover: <cases incl. edge cases>. You may run: <single test cmd for those files>. Do not change production code. If a test reveals a bug, report it under NOTES instead of fixing it."

**Gate runner** (runs after all writers have stopped; usually `--ro`, fast/mid tier): "Run these commands in <repo>, in order: <gate cmds>. Do not change any file. Report per command: PASS/FAIL, the summary line (counts), and for failures only the first ~15 relevant error lines with file:line. No full logs."

**Reviewer** (fresh session, another family than the implementer):
```
Review these changes for correctness against the goal. Scope: `git diff <baseline-or-HEAD> -- <paths>` plus new files <list>.
Goal / done-when: <…>
Acceptance criteria: <all units' Accept bullets>
House rules: <…>
Report only real defects: bugs, unmet acceptance, broken edge cases, security issues, rule violations, out-of-scope edits, leftover debug code. No style nitpicks, no "consider" suggestions.
For each finding: severity (high/med/low) | file:line | what is wrong | concrete failure scenario (input/state → wrong result) | suggested fix.
If you find nothing real, say "No defects found" and list what you checked.
```

**Verifier (fact-check of a document)**: "Check every factual claim, number, date, name and citation in <file/section> against reliable sources. For each: claim | verdict (correct / wrong / unverifiable) | evidence (source URL/title) | fix. Flag any citation you cannot find. Do not rewrite the text."

**Writer (document section)**: "Write <section> into <file> (write-set). Audience: <…>. Length: <…>. Tone and style rules: <house rules, e.g. plain student voice, no AI-style phrasing>. Use only these facts/sources: <list or file>; never add facts or citations that are not in the provided material: mark gaps as [EKSİK: …] instead."

## Follow-up turns (resume)

A resumed agent already has its brief, so send only:
```
<precise feedback or next instruction: file:line, what's wrong, expected behavior>
Same rules as before. End with the RESULT / FILES / NOTES lines.
```
