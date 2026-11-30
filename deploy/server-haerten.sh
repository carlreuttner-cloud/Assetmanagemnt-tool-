#!/usr/bin/env bash
# Grundhärtung eines frischen Servers (Ubuntu 24.04 LTS, z. B. Hetzner Cloud, Standort Deutschland).
# Einmal als root ausführen:  bash deploy/server-haerten.sh
# Vorher: Anmeldung per SSH-Schlüssel muss funktionieren, sonst sperrt man sich aus (Schritt 2).
# Das Skript ist wiederholbar. Es wurde nicht auf einem echten Server erprobt: beim ersten Einsatz
# Schritt für Schritt prüfen (siehe docs/betrieb/server-einrichten.md).
set -euo pipefail
[ "$(id -u)" = "0" ] || { echo "Bitte als root ausführen." >&2; exit 1; }
[ -s /root/.ssh/authorized_keys ] || { echo "Abbruch: kein SSH-Schlüssel in /root/.ssh/authorized_keys hinterlegt." >&2; exit 1; }

echo "1/6 Aktualisieren und Pakete"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q && apt-get upgrade -y -q
apt-get install -y -q ufw fail2ban unattended-upgrades apt-listchanges ca-certificates curl

echo "2/6 SSH: nur Schlüssel, kein Passwort"
cat > /etc/ssh/sshd_config.d/90-haertung.conf <<'SSH'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
X11Forwarding no
MaxAuthTries 3
SSH
sshd -t && systemctl reload ssh

echo "3/6 Firewall: nur SSH, HTTP (Umleitung und Zertifikat) und HTTPS"
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable

echo "4/6 Automatische Sicherheitsupdates"
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'APT'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
APT
cat > /etc/apt/apt.conf.d/52immo-neustart <<'APT'
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:00";
APT

echo "5/6 fail2ban für SSH"
cat > /etc/fail2ban/jail.d/sshd.local <<'F2B'
[sshd]
enabled = true
maxretry = 5
findtime = 10m
bantime = 1h
F2B
systemctl enable --now fail2ban
systemctl restart fail2ban

echo "6/6 Docker (offizielles Paketverzeichnis)"
if ! command -v docker >/dev/null; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" > /etc/apt/sources.list.d/docker.list
  apt-get update -q && apt-get install -y -q docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
# Hinweis: Von Docker veröffentlichte Ports umgehen ufw. Deshalb veröffentlicht
# deploy/docker-compose.prod.yml nur 80 und 443 (Caddy); Datenbank und App haben keine Ports.
echo "Fertig. Prüfen: ufw status verbose; ss -tlnp; systemctl status fail2ban unattended-upgrades"
