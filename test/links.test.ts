/**
 * Tote Links: Jede feste Adresse in `href`, `redirect()` und `revalidatePath()` muss zu einer
 * vorhandenen Seite oder Route unter src/app passen. Platzhalter (`${…}`) stehen für ein beliebiges
 * Pfadstück und passen nur auf ein `[…]`-Stück der Route. Hintergrund: Ein Link `/gesellschaften/<id>/kredite/<id>` führte ins Leere, weil die
 * Seite unter `/gesellschaften/kredite/<id>` liegt.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function dateien(ordner: string, treffer: (name: string) => boolean): string[] {
  return readdirSync(ordner).flatMap((n) => {
    const pfad = join(ordner, n);
    if (statSync(pfad).isDirectory()) return n === "generated" ? [] : dateien(pfad, treffer);
    return treffer(n) ? [pfad] : [];
  });
}

/** Routenmuster aus der Ordnerstruktur: Gruppen „(app)“ entfallen, „[id]“ passt auf ein Stück, „[...x]“ auf den Rest. */
const routen = dateien("src/app", (n) => n === "page.tsx" || n === "route.ts").map((d) =>
  d
    .replace(/^src\/app/, "")
    .replace(/\/(page\.tsx|route\.ts)$/, "")
    .split("/")
    .filter((s) => s && !/^\(.*\)$/.test(s)),
);

function passt(pfad: string): boolean {
  const teile = pfad.split("/").filter(Boolean);
  return routen.some((r) => {
    if (r.some((s) => s.startsWith("[..."))) return r.slice(0, -1).every((s, i) => (s.startsWith("[") ? teile[i] !== undefined : s === teile[i]));
    return r.length === teile.length && r.every((s, i) => s.startsWith("[") || s === teile[i]);
  });
}

/** Adressen aus dem Quelltext: nur Literale, die mit "/" beginnen. */
function adressen(quelltext: string): string[] {
  const funde: string[] = [];
  const muster = /(?:href=\{?|href:\s*|const href =\s*|redirect\(|revalidatePath\()\s*(["`])(\/[^"`]*)\1/g;
  for (const m of quelltext.matchAll(muster)) {
    // Platzhalter zuerst durch ein Zeichen ersetzen (sie können selbst „?“ enthalten), dann Abfrage und Anker abschneiden
    let pfad = m[2].replace(/\$\{[^{}]*\}/g, "\u0001");
    if (pfad.includes("${")) continue; // verschachtelte Ausdrücke: nicht prüfbar
    pfad = pfad.split(/[?#]/)[0];
    // Platzhalter als ganzes Pfadstück = beliebig; angehängte Platzhalter (z. B. `/pfad${query}`) entfallen
    pfad = pfad
      .split("/")
      .map((t) => (/^\u0001+$/.test(t) ? "*" : t.replaceAll("\u0001", "")))
      .join("/");
    funde.push(pfad);
  }
  return funde;
}

describe("Interne Links", () => {
  it("zeigen auf vorhandene Seiten oder Routen", () => {
    const tot: string[] = [];
    for (const datei of dateien("src", (n) => /\.tsx?$/.test(n))) {
      for (const pfad of adressen(readFileSync(datei, "utf8"))) {
        if (pfad === "/" || passt(pfad)) continue;
        tot.push(`${datei}: ${pfad}`);
      }
    }
    expect(tot).toEqual([]);
  });

  it("erkennt den früheren Fehler", () => {
    expect(passt("/gesellschaften/*/kredite/*")).toBe(false);
    expect(passt("/gesellschaften/kredite/*")).toBe(true);
  });
});
