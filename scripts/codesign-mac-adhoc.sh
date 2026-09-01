#!/usr/bin/env bash
# electron-builder applies electronFuses (patches Electron binary) then skips
# signing without a Developer ID. macOS kills the app with
# SIGKILL (Code Signature Invalid). Re-sign ad-hoc for local runs.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP="${1:-}"

if [[ -z "$APP" ]]; then
  for candidate in \
    "$ROOT/dist/mac-arm64/AgentDeck.app" \
    "$ROOT/dist/mac/AgentDeck.app" \
    "$ROOT/dist/mac-x64/AgentDeck.app"; do
    if [[ -d "$candidate" ]]; then
      APP="$candidate"
      break
    fi
  done
fi

if [[ -z "${APP:-}" || ! -d "$APP" ]]; then
  echo "AgentDeck.app not found under dist/. Build with electron-builder --mac first." >&2
  exit 1
fi

codesign --force --deep --sign - "$APP"
echo "Ad-hoc signed: $APP"
codesign -dv "$APP" 2>&1 | head -8
