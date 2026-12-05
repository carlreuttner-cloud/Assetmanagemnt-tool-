#!/usr/bin/env bash
# Startet die App im Hintergrund auf 0.0.0.0:3000 und wartet, bis /api/gesund antwortet
# (App läuft und erreicht die Datenbank). Protokoll: /tmp/app.log.
#
# Die App läuft aus einer Kopie des Builds außerhalb des Arbeitsordners (~/.immo-app/aktuell).
# So stören git pull, npm ci und ein neuer Build die laufende Version nicht. Ein fertiger neuer
# Build (.next/standalone/.fertig, geschrieben von bauen.sh) wird hier übernommen; antwortet er
# nicht, läuft wieder die vorherige Version.
set -euo pipefail
cd "$(dirname "$0")/.."
ARBEIT="$(pwd)"
LAUF="${IMMO_LAUFORDNER:-${HOME}/.immo-app}"
PROTOKOLL="/tmp/app.log"
WARTEN_SEKUNDEN="${IMMO_WARTEN_SEKUNDEN:-180}"
mkdir -p "${LAUF}" "${ARBEIT}/uploads"

stand() { cat "$1/.fertig" 2>/dev/null || true; }

stoppen() {
  # Der laufende Server heißt in der Prozessliste „next-server“ (nie alle node-Prozesse beenden:
  # das würde auch den Editor des Codespace treffen).
  pkill -f "next-server" 2>/dev/null || true
  for _ in $(seq 1 20); do
    pgrep -f "next-server" >/dev/null 2>&1 || return 0
    sleep 0.5
  done
  pkill -9 -f "next-server" 2>/dev/null || true
  sleep 1
}

# Startet die Version in ${LAUF}/aktuell und wartet auf /api/gesund. Rückgabe 0 = bereit.
starten_und_warten() {
  local adresse
  adresse="$(bash "${ARBEIT}/.devcontainer/adresse.sh")"
  echo "---- Start $(date -u +%Y-%m-%dT%H:%M:%SZ) ($(stand "${LAUF}/aktuell")) ----" >> "${PROTOKOLL}"
  (
    set -a; . "${ARBEIT}/.env"; set +a
    # Anmeldung und Weiterleitungen über die Codespace-Adresse (nicht localhost)
    export AUTH_URL="${adresse}" APP_URL="${adresse}" AUTH_TRUST_HOST=true
    export UPLOAD_DIR="${ARBEIT}/uploads"
    export NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
    cd "${LAUF}/aktuell"
    # Eigene Sitzung, kein Terminal an Ein- oder Ausgabe: der Server überlebt das Ende des
    # Startbefehls (postStartCommand) und das Schließen des Terminals.
    setsid nohup node --max-semi-space-size=64 server.js >> "${PROTOKOLL}" 2>&1 < /dev/null &
  )
  for _ in $(seq 1 "${WARTEN_SEKUNDEN}"); do
    if curl -fs -o /dev/null --max-time 5 http://127.0.0.1:3000/api/gesund; then
      return 0
    fi
    sleep 1
  done
  return 1
}

protokoll_zeigen() {
  echo "---- letzte Zeilen aus ${PROTOKOLL} ----"
  tail -n 30 "${PROTOKOLL}" 2>/dev/null || true
  echo "----------------------------------------"
}

# Noch nie gebaut: jetzt bauen (z. B. wenn der Build beim Erstellen abgebrochen ist).
if [ ! -f "${LAUF}/aktuell/server.js" ] && [ ! -f .next/standalone/.fertig ]; then
  echo "== Noch kein Build vorhanden: App bauen"
  bash .devcontainer/bauen.sh
fi

NEU="$(stand .next/standalone)"
UEBERNEHMEN=0
if [ -n "${NEU}" ] && [ "${NEU}" != "$(stand "${LAUF}/aktuell")" ]; then
  if [ ! -f "${LAUF}/aktuell/server.js" ] || [ "${NEU}" != "$(cat "${LAUF}/abgelehnt" 2>/dev/null || true)" ]; then
    UEBERNEHMEN=1
  fi
fi

if [ "${UEBERNEHMEN}" = "1" ]; then
  echo "== Neuen Build übernehmen"
  rm -rf "${LAUF}/neu"
  cp -r .next/standalone "${LAUF}/neu"
  stoppen
  rm -rf "${LAUF}/vorher"
  [ -d "${LAUF}/aktuell" ] && mv "${LAUF}/aktuell" "${LAUF}/vorher"
  mv "${LAUF}/neu" "${LAUF}/aktuell"
  echo "== App starten und auf /api/gesund warten"
  if ! starten_und_warten; then
    echo ""
    echo "FEHLER: Die neue Version antwortet nach ${WARTEN_SEKUNDEN} Sekunden nicht auf /api/gesund."
    protokoll_zeigen
    stoppen
    echo "${NEU}" > "${LAUF}/abgelehnt"
    rm -rf "${LAUF}/aktuell"
    if [ -d "${LAUF}/vorher" ]; then
      mv "${LAUF}/vorher" "${LAUF}/aktuell"
      echo "== Vorherige Version wieder starten"
      if starten_und_warten; then
        echo "Die vorherige Version läuft weiter: $(bash .devcontainer/adresse.sh)"
      else
        echo "FEHLER: Auch die vorherige Version startet nicht. Protokoll: tail -n 100 ${PROTOKOLL}"
      fi
    fi
    exit 1
  fi
  rm -f "${LAUF}/abgelehnt"
else
  stoppen
  echo "== App starten und auf /api/gesund warten"
  if ! starten_und_warten; then
    echo ""
    echo "FEHLER: Die App antwortet nach ${WARTEN_SEKUNDEN} Sekunden nicht auf /api/gesund."
    protokoll_zeigen
    echo "Läuft die Datenbank? Erneut versuchen: bash .devcontainer/starten.sh"
    exit 1
  fi
fi

echo "App läuft und ist bereit."
bash .devcontainer/zugang-anzeigen.sh
