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
pa_reload_webapp.py "${PA_DOMAIN}"

touch reboot
echo "Finished rebuild."
