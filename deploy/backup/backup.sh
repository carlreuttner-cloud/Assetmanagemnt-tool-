#!/bin/sh
# Verschlüsseltes Backup von Datenbank und hochgeladenen Dateien.
#
# Umgebung: PGHOST, PGUSER, PGDATABASE, PGPASSWORD (Datenbank), UPLOAD_DIR (Dateien),
# BACKUP_DIR (Ziel), BACKUP_PASSWORT (Verschlüsselung, AES-256), BACKUP_AUFBEWAHRUNG_TAGE (Standard 30),
# BACKUP_RCLONE_ZIEL (optional: zweiter Ort, z. B. zweitort:bucket/immo).
# Ergebnis: $BACKUP_DIR/immo-JJJJMMTT-HHMMSS.tar.gpg mit datenbank.dump, uploads.tar.gz und SHA256SUMS.
set -eu

: "${PGDATABASE:?PGDATABASE fehlt}" "${BACKUP_DIR:?BACKUP_DIR fehlt}" "${BACKUP_PASSWORT:?BACKUP_PASSWORT fehlt}"
if [ "${#BACKUP_PASSWORT}" -lt 20 ] || [ "$BACKUP_PASSWORT" = "bitte-ersetzen" ]; then
  echo "Backup abgebrochen: BACKUP_PASSWORT muss mindestens 20 Zeichen haben." >&2
  exit 1
fi
TAGE="${BACKUP_AUFBEWAHRUNG_TAGE:-30}"
ZEIT="$(date +%Y%m%d-%H%M%S)"
ARBEIT="$(mktemp -d)"
trap 'rm -rf "$ARBEIT"' EXIT
umask 077
mkdir -p "$BACKUP_DIR"

echo "[$(date -Iseconds)] Backup $ZEIT beginnt"
# Datenbank im eigenen Format von pg_dump (komprimiert, für pg_restore)
pg_dump --format=custom --no-owner --no-privileges --file="$ARBEIT/datenbank.dump"
# Hochgeladene Dateien (leeres Archiv, wenn es noch keine gibt)
if [ -n "${UPLOAD_DIR:-}" ] && [ -d "$UPLOAD_DIR" ]; then
  tar -czf "$ARBEIT/uploads.tar.gz" -C "$UPLOAD_DIR" .
else
  tar -czf "$ARBEIT/uploads.tar.gz" -T /dev/null
fi
(cd "$ARBEIT" && sha256sum datenbank.dump uploads.tar.gz > SHA256SUMS)

ZIEL="$BACKUP_DIR/immo-$ZEIT.tar.gpg"
# Passwort über einen Dateideskriptor, nicht über die Befehlszeile (dort wäre es in der Prozessliste sichtbar)
tar -cf - -C "$ARBEIT" datenbank.dump uploads.tar.gz SHA256SUMS \
  | gpg --batch --yes --quiet --pinentry-mode loopback --symmetric --cipher-algo AES256 --s2k-digest-algo SHA512 --s2k-count 65011712 \
        --passphrase-fd 3 --output "$ZIEL.teil" 3<<PASSWORT
$BACKUP_PASSWORT
PASSWORT
mv "$ZIEL.teil" "$ZIEL"
echo "[$(date -Iseconds)] geschrieben: $ZIEL ($(du -h "$ZIEL" | cut -f1))"

# Aufbewahrung: ältere Backups löschen
find "$BACKUP_DIR" -maxdepth 1 -name 'immo-*.tar.gpg' -mtime "+$TAGE" -print -delete | sed 's/^/gelöscht (Aufbewahrung): /'

# Zweiter Ort
if [ -n "${BACKUP_RCLONE_ZIEL:-}" ]; then
  rclone copy "$ZIEL" "$BACKUP_RCLONE_ZIEL" --quiet
  rclone delete "$BACKUP_RCLONE_ZIEL" --min-age "${TAGE}d" --include 'immo-*.tar.gpg' --quiet
  echo "[$(date -Iseconds)] kopiert nach $BACKUP_RCLONE_ZIEL"
else
  echo "[$(date -Iseconds)] Hinweis: BACKUP_RCLONE_ZIEL ist leer, das Backup liegt nur lokal."
fi
date -Iseconds > "$BACKUP_DIR/letztes-backup.txt"
echo "[$(date -Iseconds)] Backup $ZEIT fertig"
