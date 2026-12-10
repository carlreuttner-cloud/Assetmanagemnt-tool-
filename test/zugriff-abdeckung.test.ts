/**
 * Jede Seite der App und jede Server-Aktion muss die Rechte auf dem Server prüfen (`pruefeZugriff`),
 * direkt oder über eine Hilfsfunktion derselben Datei. Der Test liest den Quelltext und schlägt fehl,
 * sobald eine neue Seite oder Aktion ohne Prüfung dazukommt. Ausnahmen stehen ausdrücklich unten.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function dateien(ordner: string): string[] {
  return readdirSync(ordner).flatMap((n) => {
    const p = join(ordner, n);
    return statSync(p).isDirectory() ? dateien(p) : [p];
  });
}

/** Aktionen, die bewusst ohne Bereichsrecht auskommen (Anmeldung, eigene Einstellungen, öffentliche Links mit Schlüssel). */
const AUSNAHMEN: Record<string, string> = {
  "src/app/aktionen.ts:anmelden": "Anmeldung",
  "src/app/aktionen.ts:ssoAnmelden": "Anmeldung",
  "src/app/aktionen.ts:abmelden": "Abmeldung",
  "src/app/aktionen.ts:mandantWechseln": "prüft die Mitgliedschaft über getKontext",
  "src/app/aktionen.ts:portfolioWaehlen": "eigene Ansicht, über getKontext",
  "src/app/aktionen.ts:standWaehlen": "eigene Ansicht, über getKontext",
  "src/app/aktionen.ts:navigationWaehlen": "eigene Einstellung, über getKontext",
  "src/app/aktionen.ts:designWaehlen": "eigene Einstellung, über getKontext",
  "src/app/aktionen.ts:farbschemaWaehlen": "eigene Einstellung (Farbschema), über getKontext",
  "src/app/(app)/rechte/aktionen.ts:ansichtBeenden": "löscht nur das eigene Cookie „Ansicht als …“",
  "src/app/hochladen/[schluessel]/aktionen.ts:linkHochladen": "öffentlicher Upload-Link, prüft den Schlüssel",
  "src/app/transaktion/[schluessel]/aktionen.ts:frageStellen": "externer Datenraum, prüft den Schlüssel",
};

/** Top-Level-Funktionen einer Datei mit ihrem Rumpf (bis zur nächsten Top-Level-Deklaration). */
function funktionen(text: string): Array<{ name: string; exportiert: boolean; rumpf: string }> {
  const treffer = [...text.matchAll(/^(export\s+)?(?:async\s+)?function\s+(\w+)|^(export\s+)?const\s+(\w+)\s*=/gm)];
  return treffer.map((m, i) => ({
    name: m[2] ?? m[4],
    exportiert: !!(m[1] ?? m[3]),
    rumpf: text.slice(m.index! + m[0].length, treffer[i + 1]?.index ?? text.length),
  }));
}

/** Namen der Funktionen einer Datei, die (auch über andere Funktionen derselben Datei) `pruefeZugriff` erreichen. */
function gepruefteFunktionen(text: string): Set<string> {
  const alle = funktionen(text);
  const geprueft = new Set<string>(["pruefeZugriff"]);
  for (let neu = true; neu; ) {
    neu = false;
    for (const f of alle) {
      if (geprueft.has(f.name)) continue;
      if ([...geprueft].some((g) => new RegExp(`\\b${g}\\(`).test(f.rumpf))) {
        geprueft.add(f.name);
        neu = true;
      }
    }
  }
  return geprueft;
}

describe("Rechteprüfung auf dem Server", () => {
  const alle = dateien("src/app").map((p) => p.replaceAll("\\", "/"));

  it("jede Seite der App beginnt mit pruefeZugriff", () => {
    const ohne = alle.filter((p) => p.startsWith("src/app/(app)/") && p.endsWith("/page.tsx")).filter((p) => !/\bpruefeZugriff\(/.test(readFileSync(p, "utf8")));
    expect(ohne).toEqual([]);
  });

  it("jede Server-Aktion prüft die Rechte (oder ist eine benannte Ausnahme)", () => {
    const ohne: string[] = [];
    const benutzteAusnahmen = new Set<string>();
    for (const p of alle.filter((d) => /\.tsx?$/.test(d))) {
      const text = readFileSync(p, "utf8");
      if (!/^\s*["']use server["']/.test(text)) continue;
      const geprueft = gepruefteFunktionen(text);
      for (const f of funktionen(text)) {
        if (!f.exportiert || geprueft.has(f.name)) continue;
        const schluessel = `${p}:${f.name}`;
        if (AUSNAHMEN[schluessel]) benutzteAusnahmen.add(schluessel);
        else ohne.push(schluessel);
      }
    }
    expect(ohne).toEqual([]);
    // Ausnahmen, die es nicht mehr gibt, sollen aus der Liste verschwinden
    expect(Object.keys(AUSNAHMEN).filter((k) => !benutzteAusnahmen.has(k))).toEqual([]);
  });

  it("jede API-Route prüft Anmeldung, Rechte oder einen Schlüssel", () => {
    const OEFFENTLICH = ["src/app/api/auth/[...nextauth]/route.ts", "src/app/api/gesund/route.ts", "src/app/api/sitzung-beenden/route.ts"];
    // Reicht nur die geprüfte Annahme der Nachbar-Route weiter (Mail-Webhook unter einer Adresse, die auf „mime“ endet):
    // kein eigener Code, deshalb gilt die Prüfung von src/app/api/eingang/mail/route.ts (Signatur bzw. Schlüssel).
    const WEITERGABE = ["src/app/api/eingang/mail/mime/route.ts"];
    for (const p of WEITERGABE) expect(readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").trim()).toBe('export { POST } from "../route";');
    const ohne = alle
      .filter((p) => /\/route\.tsx?$/.test(p) && !OEFFENTLICH.includes(p) && !WEITERGABE.includes(p))
      .filter((p) => !/\b(pruefeZugriff|getKontext|kontextAusSchluessel|schluessel|Schluessel)\b/.test(readFileSync(p, "utf8")));
    expect(ohne).toEqual([]);
  });
});
