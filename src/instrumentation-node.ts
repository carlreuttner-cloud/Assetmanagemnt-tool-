import { pruefeUmgebung } from "./lib/sicherheit/umgebung";

/** Startprüfung der Umgebung; beendet den Prozess bei Fehlern. Nur in der Node-Laufzeit. */
export function pruefeStart() {
  const { fehler, warnungen } = pruefeUmgebung(process.env);
  for (const w of warnungen) console.warn(`[Umgebung] Warnung: ${w}`);
  if (fehler.length) {
    for (const f of fehler) console.error(`[Umgebung] Fehler: ${f}`);
    console.error("[Umgebung] Die App wird nicht gestartet. Bitte die Datei .env korrigieren (Vorlage: .env.example).");
    process.exit(1);
  }
}
