/**
 * CR Demo: Lücken schließen (Carl, 16.12.2026), alles frei erfunden, nur Ausgangsdaten:
 *
 * - Mietänderungen: gespeicherte Entscheidungen zu Staffel, Indexanpassung und erklärten Mietsenkungen
 *   aus der Mietentwicklung (cr-demo-mietentwicklung.ts); Mieterhöhungen und unerklärte Senkungen
 *   bleiben Vorschläge der App.
 * - HV-Berichte: je Haus mit Hausverwaltung ein übernommener Monatsbericht für die letzten zwölf Monate
 *   (Stand Monatsende). Lücken: bei etwa jedem 20. Haus fehlt der Bericht des letzten Monats, bei einer
 *   Hausverwaltung ein Monat mittendrin.
 * - Plan/Ist: Budgets 2023 und 2024 je Gesellschaft (beschlossen im Dezember des Vorjahres) aus dem
 *   Ist des Jahres mit kleinen Abweichungen, jede vierte Gesellschaft mit einer erklärten wesentlichen
 *   Abweichung.
 */
import type { PrismaClient } from "../../src/generated/prisma/client";
import { GUV_POSTEN } from "../../src/lib/finanzen";
import { dezimal } from "../../src/lib/geld";
import { zeilenwerte, type PlanWerte } from "../../src/lib/plan-ist";
import { CR_HEUTE, type CrDemo } from "./cr-demo";
import { mietentscheidungen } from "./cr-demo-mietentwicklung";
import { monatsende, monatsNummer, zufall } from "./hilfen";

const tag = (d: string) => new Date(`${d}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

const PLAN_ABWEICHUNGEN = [
  { posten: "materialaufwand", faktor: 0.85, text: "Instandhaltung höher als geplant: Austausch der Heizungsanlage vorgezogen (Demo)." },
  { posten: "umsatzerloese", faktor: 1.05, text: "Mietausfall nach Auszug eines Gewerbemieters, Neuvermietung erst nach sieben Monaten (Demo)." },
  { posten: "sonstigeAufwendungen", faktor: 0.88, text: "Rechtskosten für Räumungsklage nicht geplant (Demo)." },
] as const;

export async function ergaenzeCrLuecken(db: PrismaClient, mandantId: string, d: CrDemo, vertrag: Map<string, string>, admin: { id: string; name: string }) {
  // --- Mietänderungen: Entscheidungen ------------------------------------------------------------
  const entscheidungen = mietentscheidungen(d.haeuser);
  const angelegt = await db.mietaenderung.createMany({
    data: entscheidungen.map((e) => ({
      mandantId, mietverhaeltnisId: vertrag.get(e.vertrag)!, datum: tag(e.datum), art: e.art, notiz: e.notiz,
      entschiedenVonId: admin.id, entschiedenVon: admin.name, entschiedenAm: new Date(`${e.datum}T10:00:00Z`),
    })),
    skipDuplicates: true,
  });

  // --- HV-Berichte der letzten zwölf Monate ------------------------------------------------------
  const heuteNr = monatsNummer(CR_HEUTE);
  const zuordnungen = await db.hausverwaltungZuordnung.findMany({
    where: { mandantId },
    select: { hausId: true, hausverwaltungId: true, von: true, bis: true, haus: { select: { bezeichnung: true } } },
    orderBy: [{ haus: { bezeichnung: "asc" } }, { von: "asc" }],
  });
  const hvListe = [...new Set(zuordnungen.map((x) => x.hausverwaltungId))].sort();
  const berichte = [];
  for (const [i, zu] of zuordnungen.entries()) {
    const z = zufall(`cr-hv-bericht-${zu.haus.bezeichnung}`);
    const kurz = zu.haus.bezeichnung.split(",")[0].replace(/[^A-Za-z0-9]+/g, "_");
    for (let m = heuteNr - 11; m <= heuteNr; m++) {
      const stand = monatsende(m);
      if (stand < iso(zu.von) || (zu.bis && stand > iso(zu.bis))) continue;
      // Lücken: letzter Monat fehlt bei jedem 20. Haus, bei der zweiten Hausverwaltung fehlt August
      if (m === heuteNr && i % 20 === 6) continue;
      if (zu.hausverwaltungId === hvListe[1] && stand.slice(0, 7) === `${CR_HEUTE.slice(0, 4)}-08` && i % 3 === 0) continue;
      const eingang = new Date(`${monatsende(m + 1).slice(0, 8)}${String(z.ganz(4, 14)).padStart(2, "0")}T08:${String(z.ganz(10, 59))}:00Z`);
      berichte.push({
        mandantId, art: "HV_BERICHT" as const, dateiname: `HV-Bericht_${stand.slice(0, 7)}_${kurz}.pdf`, hausId: zu.hausId, stand: tag(stand),
        ergebnis: { kontostand: 1, ueberweisungen: z.ganz(1, 3) }, erstelltAm: eingang, quelle: "IMPORT_ADRESSE" as const, automatisch: true,
        zusammenfassung: "Monatsbericht der Hausverwaltung: Kontostand, Überweisungen und Leerstände übernommen (Demo)",
      });
    }
  }
  await db.importvorgang.createMany({ data: berichte });

  // --- Plan/Ist: Budgets 2023 und 2024 ----------------------------------------------------------
  const jahresergebnis = (w: Record<string, string | null>) => {
    const zw = zeilenwerte(Object.fromEntries(GUV_POSTEN.map((k) => [k, w[k] === null ? null : dezimal(w[k]!)])) as PlanWerte);
    return zw.ebt === null || zw.steuern === null ? null : zw.ebt.minus(zw.steuern).toFixed(2);
  };
  const gesellschaften = await db.gesellschaft.findMany({ where: { mandantId }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  let plaene = 0;
  for (const [n, g] of gesellschaften.entries()) {
    const z = zufall(`cr-plan-frueher-${g.name}`);
    const jahre = await db.geschaeftsjahr.findMany({ where: { gesellschaftId: g.id, jahr: { in: [2023, 2024] } }, orderBy: { jahr: "asc" } });
    const vorhanden = await db.planjahr.findMany({ where: { gesellschaftId: g.id }, select: { jahr: true } });
    for (const ist of jahre) {
      if (vorhanden.some((p) => p.jahr === ist.jahr)) continue;
      const abweichung = (n + ist.jahr) % 4 === 0 ? PLAN_ABWEICHUNGEN[(n + ist.jahr) % PLAN_ABWEICHUNGEN.length] : null;
      const faktoren: Partial<Record<string, number>> = abweichung ? { [abweichung.posten]: abweichung.faktor } : {};
      const w = Object.fromEntries(
        GUV_POSTEN.map((k) => [
          k,
          ist[k] === null ? (k === "personalaufwand" ? "0.00" : null) : dezimal(ist[k]!.toString()).times(faktoren[k] ?? 1 + z.ganz(-3, 3) / 100).dividedBy(1000).toDecimalPlaces(0).times(1000).toFixed(2),
        ]),
      );
      const p = await db.planjahr.create({
        data: {
          mandantId, gesellschaftId: g.id, jahr: ist.jahr, status: "BESCHLOSSEN", beschlossenAm: tag(`${ist.jahr - 1}-12-${String(z.ganz(8, 16)).padStart(2, "0")}`),
          quelle: `Budget ${ist.jahr}, Gesellschafterbeschluss (Demo)`, erstelltVon: "Demo-Daten", ...w, jahresergebnis: jahresergebnis(w),
        },
      });
      if (abweichung) await db.planerklaerung.create({ data: { mandantId, planjahrId: p.id, zeile: abweichung.posten, text: abweichung.text, erstelltVon: "Demo-Daten" } });
      plaene++;
    }
  }
  console.log(`CR Demo Lücken: ${angelegt.count} Mietänderungs-Entscheidungen, ${berichte.length} HV-Berichte, ${plaene} frühere Budgets.`);
}
