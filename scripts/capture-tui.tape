# VHS Tape - test basic capture
Output tui-test.gif

Set Shell "bash"
Set FontSize 14
Set Width 1200
Set Height 800
Set Theme "Dracula"

# Test with a simple command first
Type "echo 'VHS is working!' && ls -la"
Enter
Sleep 2s

# Now try the TUI (even if it fails, we'll see the output)
Type "DYNAMODB_ENDPOINT=http://localhost:8000 ./bin/pe.js tui 2>&1 || echo 'TUI exited'"
Enter
Sleep 5s
