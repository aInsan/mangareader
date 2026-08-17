#!/usr/bin/env bash
# One-time setup: creates the Python venv, installs backend deps, installs
# frontend deps, and builds the production frontend bundle.
set -e

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "==> Setting up backend"
cd "$APP_DIR/backend"
python3 -m venv venv
./venv/bin/pip install --upgrade pip
./venv/bin/pip install fastapi uvicorn sqlalchemy python-multipart pillow

echo "==> Setting up frontend"
cd "$APP_DIR/frontend"
npm install

echo "==> Building frontend for production"
npm run build

echo ""
echo "Setup complete."
echo "  Library folder: \$MANGA_LIBRARY_ROOT or ~/Manga by default"
echo "  Run:            $APP_DIR/launch.sh"
echo "  Stop:           $APP_DIR/stop.sh"
echo ""

# Patch the .desktop file's Exec path to this install location and offer
# to install it so the app shows up in your launcher.
sed -i "s|^Exec=.*|Exec=$APP_DIR/launch.sh|" "$APP_DIR/mangareader.desktop"

read -p "Install desktop launcher (adds 'Manga Reader' to your app launcher)? [Y/n] " -r REPLY
if [[ ! "$REPLY" =~ ^[Nn]$ ]]; then
  mkdir -p "$HOME/.local/share/applications"
  cp "$APP_DIR/mangareader.desktop" "$HOME/.local/share/applications/mangareader.desktop"
  echo "Installed. It may take a moment to appear in your launcher."
fi
