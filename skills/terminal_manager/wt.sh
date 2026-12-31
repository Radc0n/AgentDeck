#!/usr/bin/env bash
# Isolated git worktrees for parallel writer agents whose write-sets overlap.
# The worktree starts from the CURRENT working tree (uncommitted + untracked files included),
# not just HEAD, so agents see exactly what the main tree has.
#
#   wt.sh create  <repo> <name> <wt_root>   -> prints the worktree path
#   wt.sh harvest <repo> <name> <wt_root>   -> applies the agent's changes back to <repo>
#   wt.sh remove  <repo> <name> <wt_root>
#
# Nothing is committed in <repo>. Inside the worktree a throwaway detached "baseline" commit is
# made so the harvest diff contains only the agent's own changes.
set -euo pipefail
[ $# -eq 4 ] || { echo "usage: wt.sh create|harvest|remove <repo> <name> <wt_root>" >&2; exit 64; }
cmd=$1 repo=$(cd "$(git -C "$2" rev-parse --show-toplevel)" && pwd -P) name=$3
# name is a single safe path component: nothing outside wt_root can ever be targeted
[[ "$name" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]] || { echo "bad name: $name" >&2; exit 64; }
mkdir -p "$4"
root=$(cd "$4" && pwd -P)          # absolute, so every command below agrees on the location
wt="$root/$name"
patch="$root/$name.patch"
gitc() { git -c user.name=terminal_manager -c user.email=tm@localhost "$@"; }
# patch-safe diff: no textconv/external drivers/colour/custom prefixes that could corrupt or empty it
pdiff() { git -c diff.noprefix=false -c diff.mnemonicPrefix=false diff --binary --no-textconv --no-ext-diff --no-color --src-prefix=a/ --dst-prefix=b/ "$@"; }

case "$cmd" in
create)
  [ -e "$wt" ] && { echo "exists: $wt" >&2; exit 1; }
  # snapshot of tracked dirty state; empty output = clean tree (then HEAD is the right base)
  if ! base=$(gitc -C "$repo" stash create); then echo "stash create failed; not creating $name" >&2; exit 1; fi
  git -C "$repo" worktree add --detach -q "$wt" "${base:-HEAD}"
  # untracked, non-ignored files are not in the stash commit: copy them over
  (cd "$repo" && git ls-files --others --exclude-standard -z | rsync -a --from0 --files-from=- ./ "$wt/")
  # share heavy dependency dirs instead of reinstalling
  for d in node_modules .venv venv; do
    [ -d "$repo/$d" ] && [ ! -e "$wt/$d" ] && ln -s "$repo/$d" "$wt/$d"
  done
  (cd "$wt" && git add -A && gitc commit -q --no-verify --allow-empty -m "terminal_manager baseline")
  echo "$wt"
  ;;
harvest)
  (cd "$wt" && git add -A && pdiff --cached HEAD -- . ':(exclude)node_modules' ':(exclude).venv' ':(exclude)venv') > "$patch"
  if [ ! -s "$patch" ]; then echo "EMPTY no changes in $name"; exit 0; fi
  files=$(grep -c '^diff --git' "$patch" || true)
  if git -C "$repo" apply --whitespace=nowarn "$patch" 2>/dev/null; then
    echo "APPLIED $files files from $name"
  elif git -C "$repo" apply --3way --whitespace=nowarn "$patch" 2>"$root/$name.apply.err"; then
    echo "APPLIED_3WAY $files files from $name (check: git diff; conflicts are marked in files)"
  else
    echo "CONFLICT $name -> resolve by hand; patch: $patch; errors: $root/$name.apply.err"
    exit 2
  fi
  ;;
remove)
  # only a worktree registered to this repo, under wt_root, is removed; otherwise fail closed
  if git -C "$repo" worktree list --porcelain | grep -qxF "worktree $wt"; then
    git -C "$repo" worktree remove --force "$wt"
    git -C "$repo" worktree prune
    rm -f "$patch" "$root/$name.apply.err"
    echo "removed $wt"
  else
    echo "not a registered worktree of $repo: $wt (nothing removed)" >&2; exit 1
  fi
  ;;
*) echo "usage: wt.sh create|harvest|remove <repo> <name> <wt_root>" >&2; exit 64 ;;
esac
