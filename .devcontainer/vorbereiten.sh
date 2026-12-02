#!/usr/bin/env bash
# Vor jedem Build (bauen.sh) und beim Einrichten: Pakete nur bei geänderter package-lock.json neu
# installieren, Prisma-Client immer neu erzeugen, Migrationen immer einspielen.
# Sonst bricht der Build nach einem git pull mit Schemaänderungen ab
# („Property … does not exist“, „… does not exist on PrismaClient“).
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a

echo "== Pakete prüfen"
# Prüfsumme der package-lock.json vom letzten erfolgreichen Installieren (liegt in node_modules,
# verschwindet also mit den Paketen und wird nie committet).
STAND_DATEI="node_modules/.paketstand"
NEU="$(sha256sum package-lock.json | cut -d' ' -f1)"
ALT="$(cat "${STAND_DATEI}" 2>/dev/null || true)"
if [ ! -d node_modules ] || [ "${NEU}" != "${ALT}" ]; then
  echo "package-lock.json ist neu oder geändert: Pakete installieren (einige Minuten)"
  # npm ci statt npm install: installiert genau die Stände aus package-lock.json und ändert die
  # Datei nicht, damit der nächste git pull nicht an einer lokalen Änderung hängen bleibt.
  npm ci --no-audit --no-fund
  echo "${NEU}" > "${STAND_DATEI}"
else
  echo "Pakete sind schon aktuell."
fi

echo "== Prisma-Client erzeugen"
npx prisma generate

echo "== Auf die Datenbank warten"
node .devcontainer/db-pruefen.mjs warten

echo "== Migrationen einspielen"
npx prisma migrate deploy
