/**
 * Automatische Sicherheitsprüfungen für den Sicherheitsnachweis. Aufruf: npm run sicherheit:pruefen
 *  1. npm audit (bekannte Schwachstellen in Abhängigkeiten)
 *  2. Geheimnisse in den Dateien des Repositorys
 *  3. Geheimnisse und Umgebungsdateien in der gesamten Git-Historie
 *  4. Sicherheits-Kopfzeilen einer laufenden App (nur mit PRUEF_URL, z. B. http://localhost:3000)
 * Schreibt das Ergebnis nach docs/sicherheit/pruefprotokoll.md und endet mit Code 1, wenn eine
 * Prüfung nicht bestanden ist. Braucht git und npm; keine weiteren Pakete.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const lauf = (befehl, args, opt = {}) => {
  try {
    return execFileSync(befehl, args, { encoding: "utf8", maxBuffer: 1024 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"], ...opt });
  } catch (e) {
    if (opt.fehlerErlaubt) return e.stdout ?? "";
    throw e;
  }
};

/** Eindeutige Muster bekannter Schlüsselformate. */
const MUSTER = [
  ["Anthropic-Schlüssel", /sk-ant-[A-Za-z0-9_-]{20,}/],
  ["AWS-Zugangsschlüssel", /\bAKIA[0-9A-Z]{16}\b/],
  ["GitHub-Token", /\bgh[pousr]_[A-Za-z0-9]{30,}\b/],
  ["Privater Schlüssel", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["Slack-Token", /\bxox[baprs]-[A-Za-z0-9-]{10,}/],
  ["Google-API-Schlüssel", /\bAIza[0-9A-Za-z_-]{35}\b/],
  ["JWT", /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/],
  ["Datenbank-Adresse mit Passwort", /postgres(?:ql)?:\/\/[^:/@\s]+:(?!\$\{|bitte-ersetzen|immo@|EinLangesPasswort1234@)[^@\s"']{6,}@/],
];
/** Zuweisung eines zufällig aussehenden Werts an einen Namen, der nach Geheimnis klingt. */
const ZUWEISUNG = /(passwor[dt]|secret|token|api_?key|geheim|schluessel)\w*["']?\s*[:=]\s*["']([A-Za-z0-9+/=_-]{24,})["']/i;
const zufaellig = (w) => /[a-z]/.test(w) && /[A-Z]/.test(w) && /[0-9]/.test(w) && new Set(w).size >= 14;
const DATEINAME = /(^|\/)\.env(?!\.example$|\.produktion\.example$)[^/]*$|\.(pem|key|p12|pfx|jks)$|(^|\/)id_(rsa|ed25519|ecdsa)$/;
const AUSLASSEN = /^(package-lock\.json|src\/generated\/|scripts\/sicherheit-pruefen\.mjs)/;

/** Bewusst im Repository: fester Testlink des Demo-Transaktionsraums (nur Seed; Seeds sind im Produktionsbetrieb gesperrt). */
const BEKANNTE_TESTWERTE = /TESTDATENRAUM-Refinanzierung-nur-fuer-Testdaten/;
let bekannt = 0;

function pruefeZeile(zeile) {
  if (BEKANNTE_TESTWERTE.test(zeile)) return (bekannt++, null);
  for (const [name, re] of MUSTER) if (re.test(zeile)) return name;
  const m = ZUWEISUNG.exec(zeile);
  if (m && zufaellig(m[2])) return "Zufallswert in Zuweisung";
  return null;
}
const kurz = (s) => s.trim().replace(/[A-Za-z0-9+/=_-]{12,}/g, (w) => w.slice(0, 6) + "…").slice(0, 120);

const ergebnisse = [];
const melde = (titel, bestanden, einzelheiten, hinweis) => ergebnisse.push({ titel, bestanden, einzelheiten, hinweis });

// 1. npm audit
{
  const roh = lauf("npm", ["audit", "--json"], { fehlerErlaubt: true, shell: process.platform === "win32" });
  const a = JSON.parse(roh);
  const v = a.metadata.vulnerabilities;
  const liste = Object.values(a.vulnerabilities ?? {}).map((x) => `${x.name} (${x.severity})`);
  melde("Abhängigkeiten (npm audit)", v.total === 0, [`${a.metadata.dependencies.total} Pakete geprüft: kritisch ${v.critical}, hoch ${v.high}, mittel ${v.moderate}, niedrig ${v.low}`, ...liste]);
}

// 2. Dateien im Repository
{
  const dateien = lauf("git", ["ls-files"]).split("\n").filter(Boolean);
  const funde = dateien.filter((d) => DATEINAME.test(d)).map((d) => `${d}: Dateiname`);
  const treffer = lauf("git", ["grep", "-n", "-I", "-i", "-E", "sk-ant-|AKIA|gh[pousr]_|PRIVATE KEY|xox[baprs]-|AIza|eyJ|postgres(ql)?://|[Pp]asswor[dt]|[Ss]ecret|[Tt]oken|api_?key|[Gg]eheim|[Ss]chluessel"], { fehlerErlaubt: true }).split("\n");
  for (const t of treffer) {
    const m = /^([^:]+):(\d+):(.*)$/.exec(t);
    if (!m || AUSLASSEN.test(m[1])) continue;
    const art = pruefeZeile(m[3]);
    if (art) funde.push(`${m[1]}:${m[2]}: ${art}: ${kurz(m[3])}`);
  }
  melde("Geheimnisse in den Dateien des Repositorys", funde.length === 0, [`${dateien.length} Dateien geprüft`, ...funde]);
}

// 3. Git-Historie
{
  const commits = Number(lauf("git", ["rev-list", "--all", "--count"]).trim());
  const flach = lauf("git", ["rev-parse", "--is-shallow-repository"]).trim() === "true";
  const neu = [...new Set(lauf("git", ["log", "--all", "--diff-filter=A", "--name-only", "--format="]).split("\n").filter(Boolean))];
  const funde = neu.filter((d) => DATEINAME.test(d)).map((d) => `${d}: Datei war in der Historie`);
  let datei = "";
  const gesehen = new Set();
  for (const zeile of lauf("git", ["log", "--all", "-p", "--no-color", "--format=commit %h"]).split("\n")) {
    if (zeile.startsWith("+++ b/")) datei = zeile.slice(6);
    else if (zeile.startsWith("+") && !zeile.startsWith("+++") && !AUSLASSEN.test(datei)) {
      const art = pruefeZeile(zeile.slice(1));
      const eintrag = art && `${datei}: ${art}: ${kurz(zeile.slice(1))}`;
      if (eintrag && !gesehen.has(eintrag)) {
        gesehen.add(eintrag);
        funde.push(eintrag);
      }
    }
  }
  melde("Geheimnisse in der Git-Historie", funde.length === 0 && !flach, [`${commits} Commits über alle Zweige geprüft, ${neu.length} jemals angelegte Dateien`, ...(flach ? ["Die Historie ist unvollständig (flacher Klon); bitte mit vollständigem Klon wiederholen."] : []), ...funde]);
}

// 4. Sicherheits-Kopfzeilen
{
  const url = process.env.PRUEF_URL;
  if (!url) melde("Sicherheits-Kopfzeilen der laufenden App", null, ["nicht geprüft: PRUEF_URL ist nicht gesetzt"]);
  else {
    const fehler = [];
    const zeilen = [];
    for (const pfad of ["/login", "/api/gesund", "/"]) {
      const r = await fetch(url + pfad, { redirect: "manual" });
      const k = (n) => r.headers.get(n) ?? "";
      const soll = [
        ["content-security-policy", (w) => w.includes("default-src 'self'") && w.includes("frame-ancestors 'self'") && w.includes("object-src 'none'") && !w.includes("unsafe-eval")],
        ["x-content-type-options", (w) => w === "nosniff"],
        ["x-frame-options", (w) => w === "SAMEORIGIN"],
        ["referrer-policy", (w) => w === "strict-origin-when-cross-origin"],
        ["permissions-policy", (w) => w.includes("camera=()")],
        ["strict-transport-security", (w) => /max-age=\d{8,}/.test(w)],
      ];
      for (const [name, ok] of soll) if (!ok(k(name))) fehler.push(`${pfad}: ${name} fehlt oder ist falsch („${k(name).slice(0, 60)}“)`);
      if (k("x-powered-by")) fehler.push(`${pfad}: x-powered-by verrät die Technik`);
      zeilen.push(`${pfad}: Status ${r.status}, ${soll.length} Kopfzeilen geprüft`);
    }
    const frei = await fetch(url + "/", { redirect: "manual" });
    if (![302, 303, 307, 308].includes(frei.status) || !(frei.headers.get("location") ?? "").includes("/login")) fehler.push(`/ ohne Anmeldung: erwartet Weiterleitung zur Anmeldung, erhalten Status ${frei.status}`);
    else zeilen.push("/ ohne Anmeldung: Weiterleitung zur Anmeldung");
    const api = await fetch(url + "/api/v1/haeuser", { redirect: "manual" });
    if (api.status !== 401) fehler.push(`/api/v1/haeuser ohne Schlüssel: erwartet 401, erhalten ${api.status}`);
    else zeilen.push("/api/v1/haeuser ohne Schlüssel: 401");
    melde(`Sicherheits-Kopfzeilen und Zugang ohne Anmeldung (${url})`, fehler.length === 0, [...zeilen, ...fehler]);
  }
}

const zeichen = (b) => (b === null ? "nicht geprüft" : b ? "bestanden" : "NICHT bestanden");
const stand = lauf("git", ["rev-parse", "--short", "HEAD"]).trim();
const text = [
  "# Prüfprotokoll der automatischen Sicherheitsprüfungen",
  "",
  `Erzeugt am ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC mit \`npm run sicherheit:pruefen\`, Stand des Codes: \`${stand}\` (zuzüglich nicht eingecheckter Änderungen). Diese Datei wird vom Skript überschrieben.`,
  "",
  "| Prüfung | Ergebnis |",
  "| --- | --- |",
  ...ergebnisse.map((e) => `| ${e.titel} | **${zeichen(e.bestanden)}** |`),
  "",
  ...ergebnisse.flatMap((e) => [`## ${e.titel}: ${zeichen(e.bestanden)}`, "", ...e.einzelheiten.map((x) => `- ${x}`), ""]),
  `Ausgenommen ist ein bewusst eingecheckter Testwert (fester Link des Demo-Transaktionsraums aus den Testdaten, ${bekannt} Fundstellen); er gilt nur für Testdaten, die im Produktionsbetrieb nicht angelegt werden können.`,
  "",
  "Geprüft wird auf bekannte Schlüsselformate (Anthropic, AWS, GitHub, Slack, Google, private Schlüssel, JWT), Datenbank-Adressen mit Passwort, zufällig aussehende Werte in Zuweisungen an Namen wie Passwort, Secret, Token oder Schlüssel sowie Dateinamen wie `.env`, `.pem`, `.key`. Das ersetzt kein spezialisiertes Werkzeug mit größerer Mustersammlung (z. B. gitleaks), das vor dem Verkauf zusätzlich laufen sollte.",
  "",
].join("\n");
writeFileSync("docs/sicherheit/pruefprotokoll.md", text);
console.log(ergebnisse.map((e) => `${zeichen(e.bestanden).padEnd(16)} ${e.titel}\n${e.einzelheiten.map((x) => "                   " + x).join("\n")}`).join("\n"));
process.exit(ergebnisse.some((e) => e.bestanden === false) ? 1 : 0);
