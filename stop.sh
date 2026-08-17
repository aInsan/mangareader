#!/usr/bin/env bash
# Stops the manga reader backend server started by launch.sh.
PIDFILE="$HOME/.local/share/mangareader/server.pid"

if [ -f "$PIDFILE" ]; then
  PID=$(cat "$PIDFILE")
  if kill "$PID" 2>/dev/null; then
    echo "Stopped manga reader server (pid $PID)."
  else
    echo "No running process found for pid $PID (already stopped?)."
  fi
  rm -f "$PIDFILE"
else
  echo "No pidfile found. Server may not be running, or was started another way."
fi
