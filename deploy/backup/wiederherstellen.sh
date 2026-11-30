#!/bin/sh
# Stellt ein Backup wieder her: Datenbank und hochgeladene Dateien.
#
# Aufruf: wiederherstellen.sh <backup-datei.tar.gpg>
# Umgebung: PGHOST, PGUSER, PGDATABASE, PGPASSWORD (Ziel-Datenbank, wird überschrieben),
# UPLOAD_DIR (Ziel für die Dateien; leer = Dateien nicht zurückspielen), BACKUP_PASSWORT,
# WIEDERHERSTELLEN=ja (Sicherung gegen versehentliches Überschreiben).
set -eu

DATEI="${1:?Aufruf: wiederherstellen.sh <backup-datei.tar.gpg>}"
: "${PGDATABASE:?PGDATABASE fehlt}" "${BACKUP_PASSWORT:?BACKUP_PASSWORT fehlt}"
[ -f "$DATEI" ] || { echo "Datei nicht gefunden: $DATEI" >&2; exit 1; }
if [ "${WIEDERHERSTELLEN:-}" != "ja" ]; then
  echo "Abgebrochen: Die Datenbank „$PGDATABASE“ auf „${PGHOST:-localhost}“ würde überschrieben. Zum Bestätigen WIEDERHERSTELLEN=ja setzen." >&2
  exit 1
fi
ARBEIT="$(mktemp -d)"
trap 'rm -rf "$ARBEIT"' EXIT
umask 077

echo "[$(date -Iseconds)] entschlüssele $DATEI"
if ! gpg --batch --yes --quiet --pinentry-mode loopback --decrypt --passphrase-fd 3 --output "$ARBEIT/backup.tar" "$DATEI" 3<<PASSWORT
$BACKUP_PASSWORT
PASSWORT
then
  echo "Abgebrochen: Entschlüsselung fehlgeschlagen. Stimmt BACKUP_PASSWORT? Die Datenbank wurde nicht verändert." >&2
  exit 1
fi
tar -xf "$ARBEIT/backup.tar" -C "$ARBEIT" && rm -f "$ARBEIT/backup.tar"
(cd "$ARBEIT" && sha256sum -c SHA256SUMS)

echo "[$(date -Iseconds)] spiele Datenbank „$PGDATABASE“ zurück"
pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error --dbname="$PGDATABASE" "$ARBEIT/datenbank.dump"

if [ -n "${UPLOAD_DIR:-}" ]; then
  echo "[$(date -Iseconds)] spiele Dateien nach $UPLOAD_DIR zurück"
  mkdir -p "$UPLOAD_DIR"
  tar -xzf "$ARBEIT/uploads.tar.gz" -C "$UPLOAD_DIR"
fi
echo "[$(date -Iseconds)] Wiederherstellung fertig"
