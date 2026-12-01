import type { NextConfig } from "next";
import { sicherheitsKopfzeilen } from "./src/lib/sicherheit/kopfzeilen";

// Hinweis: `cacheComponents` ist bewusst nicht aktiviert. Fast jede Seite dieser App
// hängt vom angemeldeten Benutzer und Mandanten ab und wird daher pro Anfrage gerendert.
// Zusätzliche Adressen, von denen Server-Aktionen kommen dürfen (Schutz gegen CSRF). Nötig hinter
// einer Weiterleitung, die den Host ändert, z. B. GitHub Codespaces (gesetzt in .devcontainer/bauen.sh).
// Kommagetrennte Hosts ohne https://, z. B. "name-3000.app.github.dev". Wird beim Build ausgewertet.
// In GitHub Codespaces (Umgebungsvariable CODESPACES, im Build gesetzt durch .devcontainer/bauen.sh)
// schickt die Weiterleitung `origin: localhost:3000` mit `x-forwarded-host: …app.github.dev`. Damit die
// Anmeldung dort funktioniert, sind dann beide erlaubt. Lokal (Docker) und in Produktion unverändert.
const codespacesUrspruenge = process.env.CODESPACES ? ["localhost:3000", "*.app.github.dev"] : [];
const erlaubteUrspruenge = [
  ...new Set([
    ...codespacesUrspruenge,
    ...(process.env.ERLAUBTE_URSPRUENGE ?? "")
      .split(",")
      .map((h) => h.trim())
      .filter(Boolean),
  ]),
];

const nextConfig: NextConfig = {
  output: "standalone",
  // Verrät nicht, womit die App gebaut ist.
  poweredByHeader: false,
  // Die Funktionsübersicht (Hilfe) liegt außerhalb von src und muss ins Standalone-Paket.
  outputFileTracingIncludes: { "/api/hilfe/funktionsuebersicht": ["./docs/Funktionsuebersicht.pdf"] },
  // Sicherheits-Kopfzeilen für alle Antworten (CSP, HSTS, kein Einbetten auf fremden Seiten …)
  async headers() {
    return [{ source: "/:path*", headers: sicherheitsKopfzeilen(process.env.NODE_ENV !== "production") }];
  },
  experimental: {
    // Dokument-Uploads (höchstens 30 MB, Fotos 10 MB, siehe src/lib/dateispeicher.ts) plus Formularfelder
    serverActions: { bodySizeLimit: "31mb", ...(erlaubteUrspruenge.length ? { allowedOrigins: erlaubteUrspruenge } : {}) },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
