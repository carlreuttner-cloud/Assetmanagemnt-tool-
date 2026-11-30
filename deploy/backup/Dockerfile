# Backup-Container: pg_dump passend zur Datenbank (PostgreSQL 16), GnuPG für die Verschlüsselung,
# rclone für den zweiten Ort. Startet einen Zeitplan (täglich 02:30 Uhr).
FROM postgres:16-alpine
RUN apk add --no-cache gnupg rclone tar tzdata coreutils
COPY deploy/backup/backup.sh deploy/backup/wiederherstellen.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/backup.sh /usr/local/bin/wiederherstellen.sh \
 && echo "30 2 * * * /usr/local/bin/backup.sh >> /proc/1/fd/1 2>&1" > /etc/crontabs/root
ENTRYPOINT []
CMD ["crond", "-f", "-l", "8"]
