#!/bin/bash
# Simple TUI capture - click on the terminal window running the TUI
# The agent can then read ~/.pe/screenshots/tui-capture.png

SCREENSHOT_DIR="${HOME}/.pe/screenshots"
SCREENSHOT_FILE="${SCREENSHOT_DIR}/tui-capture.png"

mkdir -p "$SCREENSHOT_DIR"

echo "Click on the terminal window running the TUI..."
screencapture -o -w "$SCREENSHOT_FILE"

if [ -f "$SCREENSHOT_FILE" ]; then
    echo "Captured: $SCREENSHOT_FILE"
    ls -lh "$SCREENSHOT_FILE"
else
    echo "Capture cancelled or failed"
    exit 1
fi
