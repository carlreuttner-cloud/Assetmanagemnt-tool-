#!/usr/bin/env bash
# Produktions-Build mit der Codespace-Adresse (für Server-Aktionen hinter der Weiterleitung).
# Vorher immer: Pakete (nur bei geänderter package-lock.json), Prisma-Client, Migrationen.
set -euo pipefail
cd "$(dirname "$0")/.."
bash .devcontainer/vorbereiten.sh
echo "== App bauen (einige Minuten)"
# next.config.ts wird beim Build ausgewertet: CODESPACES sicher setzen (erlaubt localhost:3000 und *.app.github.dev).
export CODESPACES="${CODESPACES:-true}"
export ERLAUBTE_URSPRUENGE="$(bash .devcontainer/adresse.sh | sed 's#^https\?://##')"
# Ein abgebrochener Build darf nicht als fertig gelten.
rm -f .next/standalone/.fertig
npm run build
# Der eigenständige Server braucht statische Dateien und public/ neben sich.
rm -rf .next/standalone/.next/static .next/standalone/public
cp -r .next/static .next/standalone/.next/static
cp -r public .next/standalone/public
# Kennzeichen „Build vollständig“: erst damit übernimmt starten.sh diesen Build.
echo "$(cat .next/BUILD_ID) $(date -u +%Y-%m-%dT%H:%M:%SZ)" > .next/standalone/.fertig
