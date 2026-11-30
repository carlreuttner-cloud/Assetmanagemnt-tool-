#!/usr/bin/env bash
# Zeigt beim Öffnen des Codespace Adresse und Demo-Zugang im Terminal an.
cd "$(dirname "$0")/.."
PW="$(grep '^SEED_PASSWORT=' .env 2>/dev/null | cut -d= -f2- | tr -d '"')"
echo ""
echo "=================================================================="
echo " Immobilien-Portfolio (nur Demo-Daten)"
echo " Adresse:   $(bash .devcontainer/adresse.sh)"
echo "            (oder unten im Reiter „Ports“ bei Port 3000 auf die Weltkugel klicken)"
echo " Anmeldung: admin@cr-demo.local  (CR Demo Immobilien GmbH)"
echo "            admin@demo.local     (Demo Immobilien GmbH)"
echo " Passwort:  ${PW:-(fehlt: .env prüfen)}"
echo " Protokoll der App: tail -f /tmp/app.log   Neu starten: bash .devcontainer/starten.sh"
echo "=================================================================="
