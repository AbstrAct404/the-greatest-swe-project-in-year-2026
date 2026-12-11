#!/usr/bin/env bash
set -euo pipefail

PA_USER="${PA_USER:-AbstrAct404}"
PA_DOMAIN="${PA_DOMAIN:-abstract404.pythonanywhere.com}"
PA_PROJECT_DIR="${PA_PROJECT_DIR:-the-greatest-swe-project-in-year-2026}"
PA_VENV="${PA_VENV:-}"
DEPLOY_BRANCH="${DEPLOY_BRANCH:-main}"
PA_PWD="${PA_PWD:-}"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FRONTEND_DIST="$ROOT_DIR/frontend/dist"

if [[ -z "$PA_PWD" ]]; then
    echo "PA_PWD must be set in the environment." >&2
    exit 1
fi

if [[ -z "$PA_VENV" ]]; then
    echo "PA_VENV must be set to the PythonAnywhere virtualenv name." >&2
    exit 1
fi

if [[ ! -f "$FRONTEND_DIST/index.html" ]]; then
    echo "Build the frontend before deploying (frontend/dist/index.html is missing)." >&2
    exit 1
fi

if ! command -v sshpass >/dev/null 2>&1; then
    echo "sshpass is required to deploy to PythonAnywhere." >&2
    exit 1
fi

echo "Deploying to $PA_DOMAIN as $PA_USER."

sshpass -p "$PA_PWD" scp -r \
    -o "StrictHostKeyChecking no" \
    "$FRONTEND_DIST" \
    "$PA_USER@ssh.pythonanywhere.com:~/$PA_PROJECT_DIR/frontend/"

printf -v remote_command \
    'cd ~/%q && git pull --ff-only origin %q && PA_USER=%q VENV=%q PA_DOMAIN=%q DEPLOY_BRANCH=%q ./rebuild.sh' \
    "$PA_PROJECT_DIR" "$DEPLOY_BRANCH" "$PA_USER" "$PA_VENV" \
    "$PA_DOMAIN" "$DEPLOY_BRANCH"

sshpass -p "$PA_PWD" ssh -tt \
    -o "StrictHostKeyChecking no" \
    "$PA_USER@ssh.pythonanywhere.com" \
    "$remote_command"
