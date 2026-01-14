#!/usr/bin/env bash
set -euo pipefail

# ----------------------------------------------------------------------------
# ralph.sh
# ----------------------------------------------------------------------------
# A persistent loop runner ("Ralph") that drives Codex CLI in non-interactive
# mode (`codex exec`).
#
# This script is designed to run from the root of your repository.
# It reads:
#   - .ralph/system_prompt.md
#   - prd.json
#   - progress.txt
# and feeds that context into Codex each iteration.
#
# References:
# - Non-interactive mode uses `codex exec`. (docs)
# ----------------------------------------------------------------------------

# -----------------------------
# Config (optional) + defaults
# -----------------------------
RALPH_DIR=".ralph"
CONFIG_PATH="${RALPH_CONFIG:-$RALPH_DIR/config.env}"

if [ -f "$CONFIG_PATH" ]; then
  set -a
  # shellcheck disable=SC1090
  source "$CONFIG_PATH"
  set +a
fi

# -----------------------------
# Configuration (env overrides)
# -----------------------------
MAX_ITERATIONS="${MAX_ITERATIONS:-15}"
SLEEP_SECONDS="${SLEEP_SECONDS:-2}"

CODEX_BIN="${CODEX_BIN:-codex}"
CODEX_MODEL="${CODEX_MODEL:-gpt-5.2-codex}"
CODEX_REASONING="${CODEX_REASONING:-high}"
CODEX_SANDBOX="${CODEX_SANDBOX:-workspace-write}"

# Test commands (CI-equivalent + optional fast feedback)
TEST_CMD="${TEST_CMD:-}"
FAST_TEST_CMD="${FAST_TEST_CMD:-}"

# Set to 0 to disable JSON event streaming.
RALPH_JSON="${RALPH_JSON:-1}"

# When 1, uses Codex's low-friction automation preset.
# (workspace-write sandbox + on-request approvals)
CODEX_FULL_AUTO="${CODEX_FULL_AUTO:-1}"

SYSTEM_PROMPT_PATH="$RALPH_DIR/system_prompt.md"
PRD_PATH="prd.json"
PROGRESS_PATH="progress.txt"

LOG_DIR="$RALPH_DIR/logs"
STATE_PATH="$RALPH_DIR/state.json"
PARSE_SCRIPT="$RALPH_DIR/parse_codex_jsonl.py"
LAST_BRANCH_FILE="$RALPH_DIR/.last-branch"
ARCHIVE_DIR="$RALPH_DIR/archive"

# Context window strike controls
CONTEXT_WINDOW_TOKENS="${CONTEXT_WINDOW_TOKENS:-128000}"
CONTEXT_THRESHOLD_PCT="${CONTEXT_THRESHOLD_PCT:-90}"
CONTEXT_STRIKES_MAX="${CONTEXT_STRIKES_MAX:-3}"

case "$CODEX_REASONING" in
  low|medium|high|xhigh) ;;
  *)
    echo "⚠️ CODEX_REASONING=$CODEX_REASONING is invalid; using 'high'." >&2
    CODEX_REASONING="high"
    ;;
esac

# --full-auto is an alias for workspace-write; don't use it when requesting broader sandbox access.
if [ "$CODEX_SANDBOX" != "workspace-write" ]; then
  CODEX_FULL_AUTO=0
fi

is_integer() {
  [[ "${1:-}" =~ ^[0-9]+$ ]]
}

normalize_context_config() {
  if ! is_integer "$CONTEXT_WINDOW_TOKENS"; then
    echo "⚠️ CONTEXT_WINDOW_TOKENS is not numeric. Using default 128000." >&2
    CONTEXT_WINDOW_TOKENS=128000
  fi
  if ! is_integer "$CONTEXT_THRESHOLD_PCT"; then
    echo "⚠️ CONTEXT_THRESHOLD_PCT is not numeric. Using default 90." >&2
    CONTEXT_THRESHOLD_PCT=90
  fi
  if ! is_integer "$CONTEXT_STRIKES_MAX"; then
    echo "⚠️ CONTEXT_STRIKES_MAX is not numeric. Using default 3." >&2
    CONTEXT_STRIKES_MAX=3
  fi
}

# -----------------------------
# Helpers
# -----------------------------

ts_iso() {
  # Cross-platform-ish ISO timestamp (macOS date supports -u, Linux supports -Iseconds)
  if date -Iseconds >/dev/null 2>&1; then
    date -Iseconds
  else
    date -u "+%Y-%m-%dT%H:%M:%SZ"
  fi
}

write_state() {
  local status="$1"
  local iteration="$2"
  local message="$3"

  mkdir -p "$(dirname "$STATE_PATH")"

  if command -v python3 >/dev/null 2>&1; then
    python3 - "$STATE_PATH" "$status" "$iteration" "$MAX_ITERATIONS" "$(pwd)" "$CODEX_MODEL" "$(ts_iso)" "$message" <<'PY'
import json
import os
import sys

state_path = sys.argv[1]
status = sys.argv[2]
iteration = int(sys.argv[3])
max_iterations = int(sys.argv[4])
workspace = sys.argv[5]
model = sys.argv[6]
updated_at = sys.argv[7]
message = sys.argv[8]

state = {}
try:
    with open(state_path, "r", encoding="utf-8") as f:
        state = json.load(f)
        if not isinstance(state, dict):
            state = {}
except Exception:
    state = {}

state.update(
    {
        "status": status,
        "iteration": iteration,
        "max_iterations": max_iterations,
        "workspace": workspace,
        "model": model,
        "updated_at": updated_at,
        "message": message,
    }
)

tmp = f"{state_path}.tmp"
with open(tmp, "w", encoding="utf-8") as f:
    json.dump(state, f, ensure_ascii=False, indent=2)
os.replace(tmp, state_path)
PY
    return
  fi

  # Fallback: write minimal JSON (best-effort)
  local safe_message="${message//$'\n'/ }"
  safe_message="${safe_message//\"/\\\"}"
  local tmp_path="${STATE_PATH}.tmp"
  cat > "$tmp_path" <<STATE
{
  "status": "${status}",
  "iteration": ${iteration},
  "max_iterations": ${MAX_ITERATIONS},
  "workspace": "$(pwd)",
  "model": "${CODEX_MODEL}",
  "updated_at": "$(ts_iso)",
  "message": "${safe_message}"
}
STATE
  mv "$tmp_path" "$STATE_PATH"
}

require_file() {
  local path="$1"
  if [ ! -f "$path" ]; then
    echo "❌ Missing required file: $path" >&2
    exit 1
  fi
}

block_task_and_exit() {
  local reason="$1"
  if [ -z "$reason" ]; then
    return 0
  fi

  if [ "$JQ_AVAILABLE" -eq 1 ] && [ -n "$TARGET_TASK_ID" ]; then
    tmp_prd="$(mktemp)"
    jq --arg id "$TARGET_TASK_ID" --arg reason "$reason" '
      .master.tasks |= map(
        if .id == $id and (.status == "pending") then
          .status = "blocked" |
          .notes = ((.notes // "") + (if (.notes // "") == "" then "" else "\n" end) + $reason)
        else .
        end
      )
    ' "$PRD_PATH" > "$tmp_prd" && mv "$tmp_prd" "$PRD_PATH"
  fi

  write_state "blocked" "$i" "$reason"
  echo "⛔ Environment blocked: $reason" >&2
  echo "Pausing loop for manual intervention." >&2
  exit 2
}

detect_env_block_reason() {
  local output_file="$1"
  if [ ! -f "$output_file" ]; then
    return 0
  fi

  if grep -qiE "command not found: (npm|node)" "$output_file"; then
    echo "Environment missing Node/npm. Install dependencies and re-run."
    return 0
  fi

  if grep -qiE "index\\.lock|\.git.*(EPERM|EACCES|permission denied)" "$output_file"; then
    echo "Git writes blocked (index.lock). Allow .git writes or run outside sandbox."
    return 0
  fi

  if grep -qiE "sandbox.*\\.git|sandbox.*index\\.lock" "$output_file"; then
    echo "Sandbox prevented git writes. Allow .git writes or run outside sandbox."
    return 0
  fi

  if grep -qiE "EADDRINUSE|address already in use" "$output_file"; then
    echo "Port already in use. Stop the conflicting process or change ports."
    return 0
  fi

  if grep -qiE "EPERM|EACCES|permission denied|Operation not permitted" "$output_file"; then
    if grep -qiE "127\\.0\\.0\\.1|localhost|bind|listen" "$output_file"; then
      echo "Port binding blocked. Allow dev server to bind or run outside sandbox."
      return 0
    fi
    echo "Environment permission error (EPERM/EACCES)."
    return 0
  fi
}

# -----------------------------
# Preflight
# -----------------------------

normalize_context_config

require_file "$SYSTEM_PROMPT_PATH"
require_file "$PRD_PATH"

# jq is required for PRD manipulation
JQ_AVAILABLE=1
if ! command -v jq >/dev/null 2>&1; then
  JQ_AVAILABLE=0
  echo "⚠️ 'jq' not found. PRD sorting/archiving/strike tracking will be disabled." >&2
fi

# Initialize progress file if missing
if [ ! -f "$PROGRESS_PATH" ]; then
  touch "$PROGRESS_PATH"
fi

mkdir -p "$LOG_DIR"

# Archive previous run if branch changed
if [ "$JQ_AVAILABLE" -eq 1 ] && [ -f "$PRD_PATH" ] && [ -f "$LAST_BRANCH_FILE" ]; then
  CURRENT_BRANCH=$(jq -r '.branchName // empty' "$PRD_PATH" 2>/dev/null || echo "")
  LAST_BRANCH=$(cat "$LAST_BRANCH_FILE" 2>/dev/null || echo "")
  if [ -n "$CURRENT_BRANCH" ] && [ -n "$LAST_BRANCH" ] && [ "$CURRENT_BRANCH" != "$LAST_BRANCH" ]; then
    DATE=$(date +%Y-%m-%d)
    FOLDER_NAME=$(echo "$LAST_BRANCH" | sed 's|^ralph/||')
    ARCHIVE_FOLDER="$ARCHIVE_DIR/$DATE-$FOLDER_NAME"
    echo "Archiving previous run: $LAST_BRANCH"
    mkdir -p "$ARCHIVE_FOLDER"
    [ -f "$PRD_PATH" ] && cp "$PRD_PATH" "$ARCHIVE_FOLDER/"
    [ -f "$PROGRESS_PATH" ] && cp "$PROGRESS_PATH" "$ARCHIVE_FOLDER/"
    echo "   Archived to: $ARCHIVE_FOLDER"
    : > "$PROGRESS_PATH"
  fi
fi

# Track current branch
if [ "$JQ_AVAILABLE" -eq 1 ] && [ -f "$PRD_PATH" ]; then
  CURRENT_BRANCH=$(jq -r '.branchName // empty' "$PRD_PATH" 2>/dev/null || echo "")
  if [ -n "$CURRENT_BRANCH" ]; then
    echo "$CURRENT_BRANCH" > "$LAST_BRANCH_FILE"
  fi
fi

# Ensure we're in a git repo (Codex exec expects this by default)
if [ ! -d ".git" ]; then
  echo "⚠️ No .git directory detected. Initializing a git repository (required for Codex exec by default)."
  git init >/dev/null
  git add -A >/dev/null || true
  git commit -m "chore: init" >/dev/null 2>&1 || true
fi

# Verify Codex CLI is installed
if ! command -v "$CODEX_BIN" >/dev/null 2>&1; then
  echo "❌ '$CODEX_BIN' not found on PATH." >&2
  echo "   Install Codex CLI (one-time):" >&2
  echo "     npm i -g @openai/codex" >&2
  echo "   or: brew install --cask codex" >&2
  exit 1
fi

# Check authentication if possible (doesn't fail hard if the command is unavailable)
if "$CODEX_BIN" login status >/dev/null 2>&1; then
  echo "✅ Codex authentication detected."
else
  echo "⚠️ Codex does not appear authenticated (or 'codex login status' unavailable)." >&2
  echo "   Authenticate once, then re-run:" >&2
  echo "     codex login" >&2
  echo "   OR (API key):" >&2
  echo "     printenv OPENAI_API_KEY | codex login --with-api-key" >&2
  # We exit here to avoid burning iterations on auth errors.
  exit 1
fi

echo "🚀 Starting Ralph Loop (Codex CLI)"
write_state "starting" 0 "Starting Ralph loop"

for ((i=1; i<=MAX_ITERATIONS; i++)); do
  iter_tag=$(printf "%03d" "$i")
  echo "----------------------------------------------------------------"
  echo "🔄 Ralph Iteration: $i / $MAX_ITERATIONS"
  echo "----------------------------------------------------------------"

  TARGET_TASK_ID=""
  TASK_SUMMARY=""
  if [ "$JQ_AVAILABLE" -eq 1 ]; then
    TARGET_TASK_ID=$(jq -r '.master.tasks | map(select(.status == "pending")) | sort_by(.priority // 999999) | .[0].id // ""' "$PRD_PATH" 2>/dev/null || echo "")
    TASK_SUMMARY=$(jq -r '.master.tasks | map(select(.status == "pending")) | sort_by(.priority // 999999) | .[] | "\(.id) | p=\((.priority // \"na\")|tostring) | attempts=\((.attempts // 0)|tostring) | strikes=\((.contextStrikes // 0)|tostring) | \(.title)"' "$PRD_PATH" 2>/dev/null || true)
  fi

  prompt_path="$LOG_DIR/iter_${iter_tag}.prompt.txt"
  jsonl_path="$LOG_DIR/iter_${iter_tag}.jsonl"
  final_path="$LOG_DIR/iter_${iter_tag}.final.txt"

  # Build the prompt file (safe, avoids shell-quoting issues)
  {
    cat "$SYSTEM_PROMPT_PATH"
    echo
    echo "---"
    echo "RALPH CONFIG:"
    echo "TEST_CMD=${TEST_CMD:-}"
    echo "FAST_TEST_CMD=${FAST_TEST_CMD:-}"
    echo "CONTEXT_WINDOW_TOKENS=${CONTEXT_WINDOW_TOKENS}"
    echo "CONTEXT_THRESHOLD_PCT=${CONTEXT_THRESHOLD_PCT}"
    echo "CONTEXT_STRIKES_MAX=${CONTEXT_STRIKES_MAX}"
    echo
    echo "---"
    echo "CURRENT prd.json:"
    cat "$PRD_PATH"
    echo
    if [ -n "$TASK_SUMMARY" ]; then
      echo "---"
      echo "PENDING TASKS (sorted by priority):"
      echo "$TASK_SUMMARY"
      echo
    fi
    echo "---"
    echo "PREVIOUS progress.txt:"
    cat "$PROGRESS_PATH"
    echo
    echo "---"
    echo "GIT STATUS (porcelain):"
    git status --porcelain || true
    echo
    echo "---"
    echo "GIT DIFF STAT:"
    git diff --stat || true
    echo
  } > "$prompt_path"

  write_state "running" "$i" "Running Codex exec"

  # Assemble codex exec args
  exec_args=(exec)

  if [ "$RALPH_JSON" -eq 1 ]; then
    exec_args+=(--json)
  fi

  if [ "$CODEX_FULL_AUTO" -eq 1 ]; then
    exec_args+=(--full-auto)
  fi

  exec_args+=(--sandbox "$CODEX_SANDBOX")
  exec_args+=(--model "$CODEX_MODEL")
  exec_args+=(-c "model_reasoning_effort=$CODEX_REASONING")
  exec_args+=(-o "$final_path")
  exec_args+=(-) # read PROMPT from stdin

  # Run codex exec
  set +e
  if [ "$RALPH_JSON" -eq 1 ] && [ -f "$PARSE_SCRIPT" ] && command -v python3 >/dev/null 2>&1; then
    # Stream JSONL -> save raw events -> parse to human-friendly output + HUD state updates
    "$CODEX_BIN" "${exec_args[@]}" < "$prompt_path" \
      | tee "$jsonl_path" \
      | python3 "$PARSE_SCRIPT" --state "$STATE_PATH" --iteration "$i" --max "$MAX_ITERATIONS" --final "$final_path"
    CODEX_STATUS=$?
  else
    # Fallback: no JSON parsing (prints Codex formatted output to terminal)
    fallback_args=(exec)
    if [ "$CODEX_FULL_AUTO" -eq 1 ]; then
      fallback_args+=(--full-auto)
    fi
    fallback_args+=(--sandbox "$CODEX_SANDBOX")
    fallback_args+=(--model "$CODEX_MODEL")
    fallback_args+=(-c "model_reasoning_effort=$CODEX_REASONING")
    fallback_args+=(-o "$final_path")
    fallback_args+=(-)

    "$CODEX_BIN" "${fallback_args[@]}" < "$prompt_path"
    CODEX_STATUS=$?
  fi
  set -e

  if [ "$CODEX_STATUS" -ne 0 ]; then
    write_state "error" "$i" "Codex exec failed (exit ${CODEX_STATUS})"
    echo "❌ Codex exec failed with exit code: $CODEX_STATUS" >&2
    echo "See logs: $final_path and $jsonl_path" >&2
    exit "$CODEX_STATUS"
  fi

  # Show final assistant message (the important part for humans)
  echo
  echo "================ FINAL ASSISTANT MESSAGE (iter $i) ================"
  if [ -f "$final_path" ]; then
    cat "$final_path"
  else
    echo "(no final message captured)" >&2
  fi
  echo "==================================================================="
  echo

  ENV_BLOCK_REASON="$(detect_env_block_reason "$final_path")"
  if [ -n "$ENV_BLOCK_REASON" ]; then
    block_task_and_exit "$ENV_BLOCK_REASON"
  fi

  # Stop condition
  if [ -f "$final_path" ] && grep -q "<promise>COMPLETE</promise>" "$final_path"; then
    write_state "complete" "$i" "All tasks completed"
    echo "🎉 All tasks in PRD are complete. Ralph is sleeping."
    break
  fi

  # Safety: detect if PRD wasn't touched
  if git diff --quiet "$PRD_PATH"; then
    echo "⚠️ Warning: prd.json was not updated this iteration. The agent may be spinning." >&2
  else
    echo "✅ Progress made. PRD updated." 
  fi

  # Update attempt counts and context strikes for the target task
  if [ "$JQ_AVAILABLE" -eq 1 ] && [ -n "$TARGET_TASK_ID" ]; then
    TASK_STATUS=$(jq -r --arg id "$TARGET_TASK_ID" '.master.tasks[]? | select(.id == $id) | .status // ""' "$PRD_PATH" 2>/dev/null || echo "")

    if [ "$TASK_STATUS" = "pending" ]; then
      tmp_prd="$(mktemp)"
      jq --arg id "$TARGET_TASK_ID" '.master.tasks |= map(if .id == $id and (.status == "pending") then .attempts = ((.attempts // 0) + 1) else . end)' "$PRD_PATH" > "$tmp_prd" && mv "$tmp_prd" "$PRD_PATH"

      HIGH_CONTEXT=0
      if [ -f "$STATE_PATH" ]; then
        in_tok=$(jq -r '.usage.input_tokens // 0' "$STATE_PATH" 2>/dev/null || echo 0)
        out_tok=$(jq -r '.usage.output_tokens // 0' "$STATE_PATH" 2>/dev/null || echo 0)
        in_tok=${in_tok:-0}
        out_tok=${out_tok:-0}
        if [[ "$in_tok" =~ ^[0-9]+$ ]] && [[ "$out_tok" =~ ^[0-9]+$ ]] && [ "$CONTEXT_WINDOW_TOKENS" -gt 0 ]; then
          total_tok=$((in_tok + out_tok))
          usage_pct=$(( (total_tok * 100) / CONTEXT_WINDOW_TOKENS ))
          if [ "$usage_pct" -ge "$CONTEXT_THRESHOLD_PCT" ]; then
            HIGH_CONTEXT=1
          fi
        fi
      fi

      if [ "$HIGH_CONTEXT" -eq 1 ]; then
        note="Blocked: exceeded ${CONTEXT_THRESHOLD_PCT}% context window ${CONTEXT_STRIKES_MAX} times."
        tmp_prd="$(mktemp)"
        jq --arg id "$TARGET_TASK_ID" --argjson max "$CONTEXT_STRIKES_MAX" --arg note "$note" '
          .master.tasks |= map(
            if .id == $id and (.status == "pending") then
              (.contextStrikes = ((.contextStrikes // 0) + 1)) |
              (if .contextStrikes >= $max then
                 .status = "blocked" |
                 .notes = ((.notes // "") + (if (.notes // "") == "" then "" else "\n" end) + $note)
               else .
               end)
            else .
            end
          )
        ' "$PRD_PATH" > "$tmp_prd" && mv "$tmp_prd" "$PRD_PATH"
      fi
    fi
  fi

  write_state "idle" "$i" "Sleeping"
  sleep "$SLEEP_SECONDS"

done

echo "🏁 Loop Finished."
