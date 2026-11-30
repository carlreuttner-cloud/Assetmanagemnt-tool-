# Entwicklungsumgebung für Codespaces: Node 22 plus Werkzeuge für die Texterkennung der
# Testdokumente (poppler, tesseract Deutsch/Englisch).
FROM mcr.microsoft.com/devcontainers/javascript-node:1-22-bookworm
RUN apt-get update \
 && apt-get install -y --no-install-recommends poppler-utils tesseract-ocr tesseract-ocr-deu tesseract-ocr-eng \
 && rm -rf /var/lib/apt/lists/*
