#!/usr/bin/env bash
# Einmal beim Erstellen des Codespace: Pakete, Migrationen, Demo-Daten (nur bei leerer Datenbank), Build.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a
# Absoluter Pfad, weil der eigenständige Server in .next/standalone läuft
export UPLOAD_DIR="$(pwd)/uploads"
mkdir -p "${UPLOAD_DIR}"

echo "== Pakete installieren"
if [ ! -f node_modules/.package-lock.json ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
  npm ci
else
  echo "Pakete sind schon aktuell."
  npx prisma generate
fi

echo "== Auf die Datenbank warten"
node .devcontainer/db-pruefen.mjs warten

echo "== Migrationen einspielen"
npx prisma migrate deploy

# Demo-Daten nur, wenn noch kein Mandant angelegt ist (der Seed löscht sonst alles).
ANZAHL="$(node .devcontainer/db-pruefen.mjs mandanten)"
if [ "${ANZAHL}" = "0" ]; then
  echo "== Datenbank ist leer: Demo-Daten anlegen (inkl. CR Demo Immobilien GmbH, ca. 1 Minute)"
  npm run db:seed
else
  echo "== Datenbank enthält schon Daten (${ANZAHL} Mandanten): Demo-Daten bleiben unverändert"
fi

echo "== App bauen (einige Minuten)"
bash .devcontainer/bauen.sh
