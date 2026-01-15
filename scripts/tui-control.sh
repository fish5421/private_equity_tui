#!/bin/bash
# TUI Control Toolkit - Programmatic control of the TUI for agent development
# Usage:
#   ./scripts/tui-control.sh start      - Start TUI in tmux session
#   ./scripts/tui-control.sh stop       - Stop the TUI session
#   ./scripts/tui-control.sh key <key>  - Send a keystroke (1-5, q, etc)
#   ./scripts/tui-control.sh type <text> - Type text
#   ./scripts/tui-control.sh capture    - Capture current state (text + screenshot)
#   ./scripts/tui-control.sh status     - Check if TUI is running

set -e

SESSION_NAME="pe-tui"
PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SCREENSHOT_DIR="${HOME}/.pe/screenshots"
CAPTURE_FILE="${SCREENSHOT_DIR}/tui-capture.png"
TEXT_FILE="${SCREENSHOT_DIR}/tui-text.txt"

mkdir -p "$SCREENSHOT_DIR"

start_tui() {
    if tmux has-session -t "$SESSION_NAME" 2>/dev/null; then
        echo "TUI session already running. Use 'stop' first or 'capture' to inspect."
        return 0
    fi

    echo "Starting TUI in tmux session '$SESSION_NAME'..."

    # Create detached session running the TUI
    tmux new-session -d -s "$SESSION_NAME" -x 120 -y 35 \
        "cd '$PROJECT_DIR' && DYNAMODB_ENDPOINT=http://localhost:8000 ./bin/pe.js tui; read -p 'TUI exited. Press enter to close.'"

    sleep 1  # Give TUI time to render

    echo "TUI started. Use 'capture' to see it, 'key' to send input."
}

stop_tui() {
    if tmux has-session -t "$SESSION_NAME" 2>/dev/null; then
        echo "Stopping TUI session..."
        tmux kill-session -t "$SESSION_NAME"
        echo "Session stopped."
    else
        echo "No TUI session running."
    fi
}

send_key() {
    local key="$1"
    if ! tmux has-session -t "$SESSION_NAME" 2>/dev/null; then
        echo "No TUI session running. Start with 'start' first."
        exit 1
    fi

    echo "Sending key: $key"
    tmux send-keys -t "$SESSION_NAME" "$key"
    sleep 0.3  # Let TUI update
}

send_text() {
    local text="$1"
    if ! tmux has-session -t "$SESSION_NAME" 2>/dev/null; then
        echo "No TUI session running. Start with 'start' first."
        exit 1
    fi

    echo "Typing: $text"
    tmux send-keys -t "$SESSION_NAME" "$text"
    sleep 0.3
}

capture_tui() {
    if ! tmux has-session -t "$SESSION_NAME" 2>/dev/null; then
        echo "No TUI session running. Start with 'start' first."
        exit 1
    fi

    # Capture text content (with ANSI codes for color info)
    echo "Capturing text output..."
    tmux capture-pane -t "$SESSION_NAME" -p -e > "$TEXT_FILE"

    # Capture screenshot by attaching to a visible terminal
    # First, try to find a terminal running tmux attach
    echo "Text captured: $TEXT_FILE"
    echo ""
    echo "For visual screenshot, run in another terminal:"
    echo "  tmux attach -t $SESSION_NAME"
    echo "Then use: ./scripts/capture-tui.sh"
    echo ""
    echo "--- Current TUI Text State ---"
    cat "$TEXT_FILE"
}

check_status() {
    if tmux has-session -t "$SESSION_NAME" 2>/dev/null; then
        echo "TUI session '$SESSION_NAME' is running"
        echo "Window size: $(tmux display -t "$SESSION_NAME" -p '#{window_width}x#{window_height}')"
    else
        echo "No TUI session running"
    fi
}

case "${1:-help}" in
    start)
        start_tui
        ;;
    stop)
        stop_tui
        ;;
    key)
        if [ -z "$2" ]; then
            echo "Usage: $0 key <keystroke>"
            echo "Examples: $0 key 1    (switch to tab 1)"
            echo "          $0 key q    (quit)"
            exit 1
        fi
        send_key "$2"
        ;;
    type)
        if [ -z "$2" ]; then
            echo "Usage: $0 type <text>"
            exit 1
        fi
        send_text "$2"
        ;;
    capture)
        capture_tui
        ;;
    status)
        check_status
        ;;
    *)
        echo "TUI Control Toolkit"
        echo ""
        echo "Usage: $0 <command> [args]"
        echo ""
        echo "Commands:"
        echo "  start       Start TUI in tmux session"
        echo "  stop        Stop the TUI session"
        echo "  key <k>     Send keystroke (1-5 for tabs, q to quit, etc)"
        echo "  type <text> Type text into TUI"
        echo "  capture     Capture current state"
        echo "  status      Check if TUI is running"
        ;;
esac
