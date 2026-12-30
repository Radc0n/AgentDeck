#!/usr/bin/env bash
# electron-builder applies electronFuses (patches Electron binary) then skips
# signing without a Developer ID. macOS kills the app with
# SIGKILL (Code Signature Invalid), so re-sign for local runs.
#
# Prefers an "Apple Development" certificate: macOS ties Accessibility / Screen
# Recording grants to the signature, and an ad-hoc one changes on every build.
# Falls back to ad-hoc without a certificate. Override: AGENTDECK_SIGN_IDENTITY
# (certificate name or hash, or "-" for ad-hoc).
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

IDENTITY="${AGENTDECK_SIGN_IDENTITY:-}"
if [[ -z "$IDENTITY" ]]; then
  IDENTITY="$(security find-identity -v -p codesigning | awk '/"Apple Development:/ && !id { id = $2 } END { print id }')"
fi
IDENTITY="${IDENTITY:--}"

codesign --force --deep --sign "$IDENTITY" "$APP"
codesign --verify --deep --strict "$APP"
if [[ "$IDENTITY" == "-" ]]; then
  echo "Ad-hoc signed (macOS permissions reset on every build): $APP"
else
  echo "Signed with $IDENTITY: $APP"
fi
codesign -dv "$APP" 2>&1 | head -8
