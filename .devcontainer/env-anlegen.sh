#!/usr/bin/env bash
# Legt im Hauptordner eine .env mit zufälligen Werten an, falls noch keine da ist.
# Läuft vor dem Start der Container (initializeCommand), weil die Datenbank das Passwort schon beim
# ersten Start braucht. Eine vorhandene .env wird nie überschrieben.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -f .env ]; then
  echo ".env ist schon vorhanden, bleibt unverändert."
  exit 0
fi
# Zufällige Zeichenkette aus Buchstaben und Ziffern in der gewünschten Länge
zufall() {
  local s
  s="$(head -c 256 /dev/urandom | base64 | LC_ALL=C tr -dc 'A-Za-z0-9')"
  printf '%s' "${s:0:$1}"
}
DB_PW="$(zufall 32)"
cat > .env <<ENDE
# Automatisch angelegt für GitHub Codespaces ($(date -u +%Y-%m-%d)). Nur Demo-Daten, nie committen.
POSTGRES_PASSWORD="${DB_PW}"
DATABASE_URL="postgresql://immo:${DB_PW}@localhost:5432/immo?schema=public"
AUTH_SECRET="$(zufall 48)"
AUTH_TRUST_HOST=true
# Passwort aller Demo-Benutzer (wird beim Start im Terminal angezeigt)
SEED_PASSWORT="Demo-$(zufall 10)"
UPLOAD_DIR="./uploads"
ANTHROPIC_API_KEY=""
KI_MODELL=""
APP_URL=""
EINGANG_MAIL_DOMAIN=""
EINGANG_MAIL_SCHLUESSEL=""
ENDE
chmod 600 .env
echo ".env mit zufälligen Werten angelegt."
