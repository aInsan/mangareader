#!/usr/bin/env bash
# Launches the manga reader: starts the FastAPI backend (serving the built
# frontend too) if it's not already running, then opens it in a clean
# browser app-window (no tabs/URL bar) via Chromium/Chrome's --app mode.
#
# Works on Wayland out of the box since Chromium/Firefox use native
# Wayland/Ozone backends now - no special flags needed.

set -e

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$APP_DIR/backend"
PORT=8420
URL="http://127.0.0.1:$PORT"
PIDFILE="$HOME/.local/share/mangareader/server.pid"

mkdir -p "$(dirname "$PIDFILE")"

is_server_running() {
  curl -s -m 1 -o /dev/null "$URL/api/settings" 2>/dev/null
}

start_server() {
  cd "$BACKEND_DIR"
  nohup ./venv/bin/python3 -u -m uvicorn main:app --host 127.0.0.1 --port "$PORT" \
    >"$HOME/.local/share/mangareader/server.log" 2>&1 &
  echo $! >"$PIDFILE"

  # wait for it to come up
  for _ in $(seq 1 20); do
    if is_server_running; then
      return 0
    fi
    sleep 0.25
  done
  echo "Server did not start in time. Check ~/.local/share/mangareader/server.log" >&2
  exit 1
}

if ! is_server_running; then
  start_server
fi

# Open as a clean app-window. Tries Chromium-family browsers in order,
# falls back to Firefox, falls back to xdg-open (regular browser tab).
if command -v chromium >/dev/null 2>&1; then
  exec chromium --app="$URL" --ozone-platform=wayland --new-window
elif command -v google-chrome-stable >/dev/null 2>&1; then
  exec google-chrome-stable --app="$URL" --ozone-platform=wayland --new-window
elif command -v google-chrome >/dev/null 2>&1; then
  exec google-chrome --app="$URL" --ozone-platform=wayland --new-window
elif command -v firefox >/dev/null 2>&1; then
  exec firefox --new-window --kiosk "$URL"
else
  xdg-open "$URL"
fi
