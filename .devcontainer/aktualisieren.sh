#!/usr/bin/env bash
# Der eine Befehl für Updates im Codespace:
#   git pull → Pakete (nur bei geänderter package-lock.json) → Prisma-Client → Migrationen → Build
#   → Neustart → Warten auf /api/gesund → Adresse und Zugangsdaten anzeigen.
# Die Daten in der Datenbank bleiben erhalten. Schlägt ein Schritt fehl, läuft die bisherige
# Version weiter (sie läuft aus einer eigenen Kopie, siehe starten.sh).
set -uo pipefail
cd "$(dirname "$0")/.."

abbruch() {
  echo ""
  echo "=================================================================="
  echo " UPDATE FEHLGESCHLAGEN: $1"
  echo " Die bisherige Version läuft unverändert weiter:"
  echo "   $(bash .devcontainer/adresse.sh)"
  [ -n "${2:-}" ] && echo " $2"
  echo " Nach der Korrektur erneut: bash .devcontainer/aktualisieren.sh"
  echo "=================================================================="
  exit 1
}

if [ "${1:-}" != "--nach-pull" ]; then
  echo "== Neuesten Stand holen (git pull)"
  git pull --ff-only || abbruch "git pull hat nicht geklappt." "Lokale Änderungen ansehen: git status"
  # Dieses Skript kann sich durch den Pull selbst geändert haben: die neue Fassung von vorn starten.
  exec bash .devcontainer/aktualisieren.sh --nach-pull
fi

# bauen.sh: Pakete (nur bei Änderung), Prisma-Client, Migrationen, dann Build.
bash .devcontainer/bauen.sh || abbruch "Vorbereitung oder Build ist abgebrochen (Meldung steht oben)."

# starten.sh übernimmt den neuen Build, wartet auf /api/gesund und zeigt Adresse und Zugang.
# Antwortet die neue Version nicht, startet es selbst wieder die vorherige.
bash .devcontainer/starten.sh || abbruch "Die neue Version ist nicht gestartet (Meldung steht oben)." "Protokoll: tail -n 100 /tmp/app.log"

echo "Update fertig."
