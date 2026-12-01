#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FRONTEND_DIR="$ROOT_DIR/frontend"
API_URL="${VITE_API_URL:-https://abstract404.pythonanywhere.com}"

if ! command -v npm >/dev/null 2>&1; then
    echo "npm is required to start the Vite frontend." >&2
    exit 1
fi

if [[ ! -x "$FRONTEND_DIR/node_modules/.bin/vite" ]]; then
    echo "Installing frontend dependencies..."
    (cd "$FRONTEND_DIR" && npm install)
fi

echo "Frontend: http://127.0.0.1:5173"
echo "Flask API: $API_URL"
echo "Press Ctrl-C to stop the frontend."

cd "$FRONTEND_DIR"
export VITE_API_URL="$API_URL"
exec ./node_modules/.bin/vite --host 127.0.0.1 --port 5173 --strictPort
