#!/usr/bin/env bash
set -euo pipefail

# -----------------------------------------------------------------------------
# selftest.sh
# -----------------------------------------------------------------------------
# Smoke-tests the Ralph kit wiring without requiring real Codex credentials.
# It runs the loop with a fake Codex binary and validates that:
# - ralph.sh can execute
# - logs/state files are created
# - stop condition is detected
# -----------------------------------------------------------------------------

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"


echo "🧪 Ralph selftest (offline)"

# Make sure scripts are executable
chmod +x "$ROOT_DIR/.ralph/ralph.sh" "$ROOT_DIR/.ralph/hud/fake_codex.sh" || true

# 1) Run ralph.sh in a temporary sandbox repo using the fake codex CLI
TMP_DIR="$(mktemp -d)"
cleanup() { rm -rf "$TMP_DIR"; }
trap cleanup EXIT

cp -R "$ROOT_DIR"/. "$TMP_DIR"/
cd "$TMP_DIR"

# Init git so ralph.sh doesn't have to
git init >/dev/null

git config user.email "ralph-selftest@example.com"
git config user.name "Ralph Selftest"

# Ensure required files exist
[ -f prd.json ] || { echo "❌ prd.json missing in selftest copy" >&2; exit 1; }
touch progress.txt

# First commit
git add -A >/dev/null || true
git commit -m "chore: init" >/dev/null 2>&1 || true

echo "▶️ Running ralph.sh with fake Codex..."

FAKE_CODEX_COMPLETE_AFTER=1 \
CODEX_BIN=".ralph/hud/fake_codex.sh" \
MAX_ITERATIONS=2 \
SLEEP_SECONDS=0 \
RALPH_JSON=1 \
CODEX_MODEL="fake-model" \
./.ralph/ralph.sh

# Validate artifacts
[ -f .ralph/hud/state.json ] || { echo "❌ state.json not created" >&2; exit 1; }
[ -f .ralph/logs/iter_001.final.txt ] || { echo "❌ iter_001.final.txt not created" >&2; exit 1; }
[ -f .ralph/logs/iter_001.jsonl ] || { echo "❌ iter_001.jsonl not created" >&2; exit 1; }

grep -q "<promise>COMPLETE</promise>" .ralph/logs/iter_001.final.txt || { echo "❌ stop condition not found in final message" >&2; exit 1; }

echo "✅ Ralph selftest passed"
