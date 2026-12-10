/**
 * Speichert den sichtbaren Text der Kennzahlen-Seiten beider Demo-Mandanten (CLAUDE.md:
 * „Design-Änderungen ändern keine Zahlen“) und vergleicht zwei Läufe.
 *
 *   node scripts/seitentext-vergleich.mjs speichern <ordner> [basis-url]
 *   node scripts/seitentext-vergleich.mjs vergleichen <ordner-vorher> <ordner-nachher>
 *
 * Erwartet eine laufende App (Standard http://localhost:3000) mit beiden Demo-Mandanten und
 * SEED_PASSWORT aus der Umgebung bzw. .env. Uhrzeiten („vor 3 Minuten“) werden vor dem Vergleich entfernt.
 */
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import "dotenv/config";

/** Playwright aus dem Projekt oder global installiert (Cloud-Umgebung, Codespace). */
function ladePlaywright() {
  const require = createRequire(import.meta.url);
  try {
    return require("playwright");
  } catch {
    return require(join(execSync("npm root -g").toString().trim(), "playwright"));
  }
}

const SEITEN = ["/", "/gesellschaften", "/haeuser", "/mieter", "/fristen", "/portfolios", "/renditen", "/leerstaende", "/kredite", "/auswertungen", "/beteiligte"];
const ZUGAENGE = [
  { name: "demo", email: "admin@demo.local" },
  { name: "cr-demo", email: "admin@cr-demo.local" },
];

async function speichern(ordner, basis = "http://localhost:3000") {
  const { chromium } = ladePlaywright();
  const browser = await chromium.launch();
  await mkdir(ordner, { recursive: true });
  for (const z of ZUGAENGE) {
    const seite = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "de-DE", timezoneId: "Europe/Berlin" })).newPage();
    await seite.goto(`${basis}/login`);
    await seite.fill('input[name="email"]', z.email);
    await seite.fill('input[name="passwort"]', process.env.SEED_PASSWORT ?? "");
    await Promise.all([seite.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 }), seite.click('button[type="submit"]')]);
    for (const pfad of SEITEN) {
      await seite.goto(`${basis}${pfad}`, { waitUntil: "networkidle", timeout: 120000 });
      const text = await seite.locator("main").innerText();
      await writeFile(join(ordner, `${z.name}${pfad === "/" ? "_uebersicht" : pfad.replace(/\//g, "_")}.txt`), text);
    }
    await seite.context().close();
  }
  await browser.close();
}

const bereinige = (t) => t.replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, "hh:mm").replace(/vor \d+ (Sekunden|Minuten|Stunden)/g, "vor …");

async function vergleichen(a, b) {
  let abweichungen = 0;
  for (const datei of (await readdir(a)).sort()) {
    const [x, y] = await Promise.all([readFile(join(a, datei), "utf8"), readFile(join(b, datei), "utf8").catch(() => null)]);
    if (y === null) {
      console.log(`fehlt nachher: ${datei}`);
      abweichungen++;
      continue;
    }
    const zx = bereinige(x).split("\n");
    const zy = bereinige(y).split("\n");
    const nurVorher = zx.filter((l) => !zy.includes(l));
    const nurNachher = zy.filter((l) => !zx.includes(l));
    if (nurVorher.length || nurNachher.length) {
      abweichungen++;
      console.log(`\n== ${datei}`);
      for (const l of nurVorher.slice(0, 20)) console.log(`- ${l}`);
      for (const l of nurNachher.slice(0, 20)) console.log(`+ ${l}`);
    }
  }
  console.log(abweichungen ? `\n${abweichungen} Seiten mit Abweichungen` : "Alle Seiten gleich.");
  process.exitCode = abweichungen ? 1 : 0;
}

const [befehl, x, y] = process.argv.slice(2);
if (befehl === "speichern") await speichern(x, y);
else if (befehl === "vergleichen") await vergleichen(x, y);
else console.log("Aufruf: speichern <ordner> [url] | vergleichen <vorher> <nachher>");
