#!/usr/bin/env bash
# Einmal beim Erstellen des Codespace: Pakete, Prisma-Client, Migrationen, Demo-Daten (nur bei leerer Datenbank), Build.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a
# Absoluter Pfad, weil der eigenständige Server in .next/standalone läuft
export UPLOAD_DIR="$(pwd)/uploads"
mkdir -p "${UPLOAD_DIR}"

# Pakete (nur bei geänderter package-lock.json), Prisma-Client, Migrationen
bash .devcontainer/vorbereiten.sh

# Demo-Daten nur, wenn noch kein Mandant angelegt ist (der Seed löscht sonst alles).
ANZAHL="$(node .devcontainer/db-pruefen.mjs mandanten)"
if [ "${ANZAHL}" = "0" ]; then
  echo "== Datenbank ist leer: Demo-Daten anlegen (inkl. CR Demo Immobilien GmbH, ca. 1 Minute)"
  npm run db:seed
else
  echo "== Datenbank enthält schon Daten (${ANZAHL} Mandanten): Demo-Daten bleiben unverändert"
fi

bash .devcontainer/bauen.sh
