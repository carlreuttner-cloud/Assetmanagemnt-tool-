import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { DESIGNS, designAttribut } from "@/lib/farben";
import { FORM_TOKENS } from "@/lib/design-form";

const css = readFileSync(join(__dirname, "../src/app/globals.css"), "utf8");

/** Inhalt der Regel, deren Selektor genau `[data-design="x"]` enthält und Tokens setzt. */
function tokenBlock(d: string): string {
  const re = new RegExp(`(^|\\n)([^{}\\n]*\\[data-design="${d}"\\][^{}]*)\\{([^}]*)\\}`, "g");
  const bloecke = [...css.matchAll(re)].map((m) => m[3]).filter((b) => /--schrift-titel\s*:/.test(b));
  expect(bloecke, `Token-Regel für ${d}`).toHaveLength(1);
  return bloecke[0];
}

describe("Design-Tokens (Form, Schrift, Dichte, Bewegung) in globals.css", () => {
  for (const d of DESIGNS) {
    it(`${d}: setzt jedes Token`, () => {
      const block = tokenBlock(designAttribut(d));
      const fehlt = FORM_TOKENS.filter((t) => !new RegExp(`${t}\\s*:`).test(block));
      expect(fehlt).toEqual([]);
    });
    it(`${d}: Bewegung 150–200 ms`, () => {
      const ms = Number(/--dauer:\s*(\d+)ms/.exec(tokenBlock(designAttribut(d)))?.[1]);
      expect(ms).toBeGreaterThanOrEqual(150);
      expect(ms).toBeLessThanOrEqual(200);
    });
  }

  it("Klassisch ist auch ohne Attribut (:root) gesetzt", () => {
    expect(css).toMatch(/:root,\s*\[data-design="klassisch"\]\s*\{[^}]*--schrift-titel/);
  });

  it("keine externen Schriftdateien (nur Systemschriften)", () => {
    expect(css).not.toMatch(/@font-face|fonts\.googleapis|url\([^)]*\.(woff2?|ttf|otf)/);
  });

  it("Modern: keine Kachel-Tönung der Reihe nach (nth-child), Tönung nur über data-ton", () => {
    expect(css).not.toMatch(/\[data-kachel\]:nth-child/);
    expect(css).not.toContain("--kachel-ton-");
  });
});

/** Alle .ts/.tsx-Dateien unter src. */
function dateien(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === "generated" ? [] : dateien(p);
    return /\.(tsx?|css)$/.test(n) ? [p] : [];
  });
}

describe("slate-400 nie als Textfarbe", () => {
  it("text-slate-400 nur für Gesperrtes (disabled:), Nebentext in der Seitenleiste über text-leiste-neben", () => {
    const funde: string[] = [];
    for (const f of dateien(join(__dirname, "../src"))) {
      readFileSync(f, "utf8")
        .split("\n")
        .forEach((z, i) => {
          for (const m of z.matchAll(/([\w:-]*)text-slate-400\b/g)) if (!/disabled:/.test(m[1])) funde.push(`${f.split("/src/")[1]}:${i + 1}`);
          if (/color:\s*var\(--color-slate-400\)/.test(z)) funde.push(`${f.split("/src/")[1]}:${i + 1}`);
        });
    }
    expect(funde).toEqual([]);
  });
});
