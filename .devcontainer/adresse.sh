#!/usr/bin/env bash
# Öffentliche Adresse der App: im Codespace https://<name>-3000.<domain>, sonst http://localhost:3000.
if [ -n "${CODESPACE_NAME:-}" ] && [ -n "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-}" ]; then
  echo "https://${CODESPACE_NAME}-3000.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}"
else
  echo "http://localhost:3000"
fi
