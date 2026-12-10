/**
 * Hintergrunddienst (Docker-Dienst „worker“): Tagesabgleich der Team-Postfächer, Versand der Tagesberichte
 * und das Löschen nicht übernommener Einspieldateien. Warteschlange in PostgreSQL (pg-boss, eigenes Schema
 * „pgboss“), kein Redis.
 *  - Jede Minute prüft der Takt, welche Postfächer fällig sind (eingestellte Uhrzeit, Europe/Berlin, je Tag ein
 *    Lauf) oder „Jetzt abgleichen“ angefordert haben, und stellt je Postfach einen Auftrag ein.
 *  - Je Postfach läuft nie mehr als ein Auftrag (Warteschlange mit `singletonKey`, dazu die Sperre in der Datenbank).
 *  - Schlägt ein Lauf fehl, wird er nach einer Pause wiederholt (höchstens dreimal, Abstand wächst). Jeder Versuch
 *    steht im Protokoll der Läufe.
 */
import "dotenv/config";
import { PgBoss } from "pg-boss";
import { sendeFaelligeTagesberichte } from "../src/lib/daten/tagesbericht";
import { faelligeAbgleiche, gleichePostfachAb, loescheAlteEinspieldateien } from "../src/lib/daten/team-postfach";

const TAKT = "takt";
const ABGLEICH = "postfach-abgleich";
const AUFRAEUMEN = "einspieldateien-loeschen";

type AbgleichAuftrag = { postfachId: string; ausloeser: "ZEITPLAN" | "HAND" };

async function start() {
  const verbindung = process.env.DATABASE_URL;
  if (!verbindung) throw new Error("DATABASE_URL fehlt");
  // Das Prisma-Schema hängt als ?schema=… an der Adresse; pg kennt den Parameter nicht.
  const adresse = new URL(verbindung);
  adresse.searchParams.delete("schema");
  const boss = new PgBoss({ connectionString: adresse.toString(), schema: "pgboss" });
  boss.on("error", (e) => console.error("Hintergrunddienst:", e instanceof Error ? e.message : "Fehler"));
  await boss.start();

  await boss.createQueue(TAKT, { policy: "stately", retryLimit: 0, expireInSeconds: 300 });
  // „stately“ mit singletonKey: je Postfach höchstens ein wartender und ein laufender Auftrag
  await boss.createQueue(ABGLEICH, { policy: "stately", retryLimit: 3, retryDelay: 600, retryBackoff: true, retryDelayMax: 3600, expireInSeconds: 3 * 60 * 60 });
  await boss.createQueue(AUFRAEUMEN, { policy: "stately", retryLimit: 1, expireInSeconds: 1800 });

  await boss.schedule(TAKT, "* * * * *", null, { tz: "Europe/Berlin" });
  await boss.schedule(AUFRAEUMEN, "30 3 * * *", null, { tz: "Europe/Berlin" });

  await boss.work(TAKT, async () => {
    for (const a of await faelligeAbgleiche()) await boss.send(ABGLEICH, a, { singletonKey: a.postfachId });
    for (const r of await sendeFaelligeTagesberichte()) console.log(`Tagesbericht ${r.mandantId}: ${r.ergebnis.ok ? `gesendet (${r.ergebnis.anzahl})` : r.ergebnis.grund}`);
  });

  await boss.work<AbgleichAuftrag>(ABGLEICH, async ([auftrag]) => {
    const { postfachId, ausloeser } = auftrag.data;
    const r = await gleichePostfachAb(postfachId, ausloeser);
    console.log(`Abgleich ${postfachId}: ${r.status}, ${r.mails} Mails gesehen, ${r.neu} neu, ${r.automatisch} automatisch`);
    // Fehler (z. B. Server nicht erreichbar): werfen, damit die Warteschlange nach einer Pause wiederholt
    if (r.status === "FEHLER") throw new Error("Abgleich fehlgeschlagen");
  });

  await boss.work(AUFRAEUMEN, async () => {
    const r = await loescheAlteEinspieldateien();
    console.log(`Aufräumen: ${r.dateien} Dateien, ${r.sitzungen} Sitzungen gelöscht`);
  });

  console.log("Hintergrunddienst läuft (Team-Postfach, Tagesbericht, Aufräumen)");
  const ende = async () => {
    await boss.stop({ graceful: true, timeout: 30_000 }).catch(() => undefined);
    process.exit(0);
  };
  process.on("SIGTERM", ende);
  process.on("SIGINT", ende);
}

start().catch((e) => {
  console.error("Hintergrunddienst konnte nicht starten:", e instanceof Error ? e.message : "Fehler");
  process.exit(1);
});
