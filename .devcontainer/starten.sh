#!/usr/bin/env bash
# Startet die App im Hintergrund auf Port 3000 (Protokoll: /tmp/app.log).
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .next/standalone/server.js ] || bash .devcontainer/bauen.sh
# Der laufende Server heißt in der Prozessliste „next-server“.
pkill -f "next-server" 2>/dev/null || true
sleep 1
ADRESSE="$(bash .devcontainer/adresse.sh)"
(
  set -a; . ./.env; set +a
  # Anmeldung und Weiterleitungen über die Codespace-Adresse (nicht localhost)
  export AUTH_URL="${ADRESSE}" APP_URL="${ADRESSE}" AUTH_TRUST_HOST=true
  export UPLOAD_DIR="$(pwd)/uploads"
  export NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
  setsid nohup node .next/standalone/server.js > /tmp/app.log 2>&1 &
)
for i in $(seq 1 60); do
  curl -s -o /dev/null http://localhost:3000/login && break
  sleep 1
done
echo "App läuft: ${ADRESSE}"
