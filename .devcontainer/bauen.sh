#!/usr/bin/env bash
# Produktions-Build mit der Codespace-Adresse (für Server-Aktionen hinter der Weiterleitung).
set -euo pipefail
cd "$(dirname "$0")/.."
# next.config.ts wird beim Build ausgewertet: CODESPACES sicher setzen (erlaubt localhost:3000 und *.app.github.dev).
export CODESPACES="${CODESPACES:-true}"
export ERLAUBTE_URSPRUENGE="$(bash .devcontainer/adresse.sh | sed 's#^https\?://##')"
npm run build
# Der eigenständige Server braucht statische Dateien und public/ neben sich.
rm -rf .next/standalone/.next/static .next/standalone/public
cp -r .next/static .next/standalone/.next/static
cp -r public .next/standalone/public
