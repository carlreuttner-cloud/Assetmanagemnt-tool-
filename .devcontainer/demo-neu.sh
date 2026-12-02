#!/usr/bin/env bash
# Demo-Daten neu laden: löscht ALLE Daten in der Datenbank des Codespace und legt die Demo-Mandanten
# (inkl. CR Demo Immobilien GmbH) neu an. Danach neu anmelden. Ohne Rückfrage: --ja
set -euo pipefail
cd "$(dirname "$0")/.."
if [ "${1:-}" != "--ja" ]; then
  read -r -p "Alle Daten löschen und Demo-Daten neu laden? (j/N) " ANTWORT
  case "${ANTWORT}" in
    j|J|ja|Ja|JA) ;;
    *) echo "Abgebrochen, nichts geändert."; exit 0 ;;
  esac
fi
set -a; . ./.env; set +a
export UPLOAD_DIR="$(pwd)/uploads"
node .devcontainer/db-pruefen.mjs warten
echo "== Migrationen einspielen"
npx prisma migrate deploy
echo "== Demo-Daten neu laden (ca. 1 Minute)"
npm run db:seed
echo "Fertig. Bitte neu anmelden."
bash .devcontainer/zugang-anzeigen.sh
