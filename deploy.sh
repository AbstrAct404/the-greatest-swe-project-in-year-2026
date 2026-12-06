#!/usr/bin/env bash
set -euo pipefail

PA_USER="${PA_USER:-abstract404}"
PA_DOMAIN="${PA_DOMAIN:-abstract404.pythonanywhere.com}"
PA_PROJECT_DIR="${PA_PROJECT_DIR:-the-greatest-swe-project-in-year-2026}"
PA_VENV="${PA_VENV:-}"
DEPLOY_BRANCH="${DEPLOY_BRANCH:-main}"
PA_PWD="${PA_PWD:-}"

if [[ -z "$PA_PWD" ]]; then
    echo "PA_PWD must be set in the environment." >&2
    exit 1
fi

if [[ -z "$PA_VENV" ]]; then
    echo "PA_VENV must be set to the PythonAnywhere virtualenv name." >&2
    exit 1
fi

if ! command -v sshpass >/dev/null 2>&1; then
    echo "sshpass is required to deploy to PythonAnywhere." >&2
    exit 1
fi

echo "Deploying to $PA_DOMAIN as $PA_USER."

sshpass -p "$PA_PWD" ssh \
    -o "StrictHostKeyChecking no" \
    "$PA_USER@ssh.pythonanywhere.com" <<EOF
cd ~/$PA_PROJECT_DIR
PA_USER=$PA_USER VENV=$PA_VENV PA_DOMAIN=$PA_DOMAIN DEPLOY_BRANCH=$DEPLOY_BRANCH ./rebuild.sh
EOF
