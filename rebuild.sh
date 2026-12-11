#!/bin/bash
# This runs on PythonAnywhere servers: fetches new code,
# installs needed packages, and restarts the server.
set -euo pipefail

touch rebuild
echo "Rebuilding ${PA_DOMAIN}"

echo "Pulling code from ${DEPLOY_BRANCH:-main}"
git pull --ff-only origin "${DEPLOY_BRANCH:-main}"

echo "Activating the virtualenv ${VENV} for user ${PA_USER}"
source "/home/${PA_USER}/.virtualenvs/${VENV}/bin/activate"

echo "Install packages"
python -m pip install --upgrade -r requirements.txt

echo "Reloading the web app ${PA_DOMAIN}"
WSGI_FILE="/var/www/${PA_DOMAIN//./_}_wsgi.py"
if [[ ! -f "$WSGI_FILE" ]]; then
    echo "PythonAnywhere WSGI file not found: $WSGI_FILE" >&2
    exit 1
fi
touch "$WSGI_FILE"

touch reboot
echo "Finished rebuild."
