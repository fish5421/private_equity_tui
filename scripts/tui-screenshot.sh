#!/bin/bash
# TUI Screenshot Tool - Captures terminal window for agent visual inspection
# Usage: ./scripts/tui-screenshot.sh [terminal_app]
# terminal_app: "iterm", "wezterm", or "terminal" (default: auto-detect)

set -e

SCREENSHOT_DIR="${HOME}/.pe/screenshots"
SCREENSHOT_FILE="${SCREENSHOT_DIR}/tui-capture.png"

mkdir -p "$SCREENSHOT_DIR"

get_window_id() {
    local app_name="$1"
    osascript -e "
        tell application \"System Events\"
            set frontWindow to first window of process \"$app_name\"
            return id of frontWindow
        end tell
    " 2>/dev/null
}

capture_by_app_name() {
    local app_name="$1"
    local bundle_id="$2"

    # Bring window to front
    osascript -e "tell application \"$app_name\" to activate" 2>/dev/null
    sleep 0.3

    # Capture the frontmost window of the app
    screencapture -o -w -l $(osascript -e "
        tell application \"System Events\"
            tell process \"$app_name\"
                set frontWindow to front window
                return id of frontWindow
            end tell
        end tell
    ") "$SCREENSHOT_FILE" 2>/dev/null || {
        # Fallback: interactive window selection
        echo "Auto-capture failed. Using window selection mode..."
        echo "Click on the terminal window running the TUI."
        screencapture -o -w "$SCREENSHOT_FILE"
    }
}

# Detect or use specified terminal
TERMINAL_APP="${1:-auto}"

if [ "$TERMINAL_APP" = "auto" ]; then
    # Try to detect running terminal with TUI
    if pgrep -q "iTerm2"; then
        TERMINAL_APP="iterm"
    elif pgrep -q "wezterm"; then
        TERMINAL_APP="wezterm"
    elif pgrep -q "Terminal"; then
        TERMINAL_APP="terminal"
    else
        echo "No terminal detected. Please specify: iterm, wezterm, or terminal"
        exit 1
    fi
fi

case "$TERMINAL_APP" in
    iterm|iTerm|iTerm2)
        echo "Capturing iTerm2 window..."
        capture_by_app_name "iTerm2" "com.googlecode.iterm2"
        ;;
    wezterm)
        echo "Capturing WezTerm window..."
        capture_by_app_name "wezterm-gui" "org.wezfurlong.wezterm"
        ;;
    terminal|Terminal)
        echo "Capturing Terminal.app window..."
        capture_by_app_name "Terminal" "com.apple.Terminal"
        ;;
    *)
        echo "Unknown terminal: $TERMINAL_APP"
        echo "Supported: iterm, wezterm, terminal"
        exit 1
        ;;
esac

if [ -f "$SCREENSHOT_FILE" ]; then
    echo "Screenshot saved: $SCREENSHOT_FILE"
    echo "File size: $(du -h "$SCREENSHOT_FILE" | cut -f1)"
else
    echo "Screenshot failed!"
    exit 1
fi
