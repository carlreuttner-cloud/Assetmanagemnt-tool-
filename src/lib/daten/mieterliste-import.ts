import "server-only";
import { type Texte } from "@/i18n";
import { alsDbDatum, type IsoDatum } from "@/lib/datum";
import { dezimal } from "@/lib/geld";
import type { MieterImportPlan, Mieterliste, PlanAktion, PlanZeile } from "@/lib/import/mieterliste";
import type { ImportDatei } from "./import-datei";
import { fuehreImportDurch, fundstelleZeile, type ImportKontext, type ImportKopf, type ImportZahlen } from "./importvorgang";
import { legeStandAn, standZeilenAusListe } from "./mieterstand";

export function zaehlePlan(zeilen: PlanZeile[]): Record<PlanAktion, number> {
  const anzahl: Record<PlanAktion, number> = { neu: 0, aendern: 0, mieterwechsel: 0, auszug: 0, unveraendert: 0, fehler: 0 };
  for (const z of zeilen) anzahl[z.aktion]++;
  return anzahl;
}

/**
 * Übernimmt eine geplante Mieterliste als ein Importvorgang: alles oder nichts (bricht eine Zeile ab, ist nichts
 * gespeichert), Originaldatei als Dokument, jede Änderung mit Zeile im Protokoll, dazu der Stand der Liste.
 */
export async function uebernehmeMieterliste(
  k: ImportKontext & { benutzerName: string },
  t: Texte,
  e: { haus: { id: string; bezeichnung: string }; stand: IsoDatum; liste: Mieterliste; plan: MieterImportPlan; datei: Pick<ImportDatei, "daten" | "dateiname">; blatt: string | null },
  /**
   * Für das Fenster „Daten einspielen“: Angaben zum Vorgang (Quelle, Eingang, vorhandenes Original), abgewählte Zeilen
   * und „nur Stand“ (ältere Liste: Der Stand wird als weiterer Punkt abgelegt, die laufenden Mietverhältnisse bleiben).
   */
  optionen: { kopf?: Partial<ImportKopf>; ohneZeilen?: ReadonlySet<number>; nurStand?: boolean } = {},
) {
  const { haus, stand, liste, plan, datei } = e;
  const anzahl = zaehlePlan(plan.zeilen);
  return fuehreImportDurch(
    k,
    {
      art: "MIETERLISTE",
      dateiname: datei.dateiname,
      hausId: haus.id,
      stand,
      original: {
        daten: datei.daten,
        dateiname: datei.dateiname,
        titel: `${t.importprotokoll.arten.MIETERLISTE} ${haus.bezeichnung}, ${t.importe.stand} ${stand.split("-").reverse().join(".")}`,
        datum: stand,
        bezug: { hausId: haus.id },
      },
      ...optionen.kopf,
    },
    t,
  async (db, h): Promise<{ zahlen: ImportZahlen; status?: "UEBERNOMMEN" | "TEILWEISE_ABGELEHNT" }> => {
    // Mehrfach genannte neue Mieter (z. B. Wohnung und Stellplatz) nur einmal anlegen
    const neueMieter = new Map<string, string>();
    const mieterId = async (name: string, vorhanden: string | null) => {
      if (vorhanden) return vorhanden;
      const key = name.toLowerCase();
      if (!neueMieter.has(key)) neueMieter.set(key, (await db.mieter.create({ data: { name } as never })).id);
      return neueMieter.get(key)!;
    };

    for (const z of plan.zeilen) {
      if (z.aktion === "fehler" || z.aktion === "unveraendert" || optionen.nurStand || optionen.ohneZeilen?.has(z.zeile)) continue;
      h.fundstelle(fundstelleZeile(t, e.blatt, z.zeile));
      let einheitId = z.einheitId;
      if (!einheitId && z.neueEinheit) {
        const erwartet = z.einheitAenderungen.find((a) => a.feld === "erwarteteMiete")?.neu ?? null;
        einheitId = (
          await db.einheit.create({
            data: { hausId: haus.id, bezeichnung: z.einheit, art: z.neueEinheit.art, flaeche: z.neueEinheit.flaeche, erwarteteMiete: erwartet } as never,
          })
        ).id;
      } else if (einheitId && z.einheitAenderungen.length > 0) {
        const daten: Record<string, string | null> = {};
        for (const a of z.einheitAenderungen) daten[a.feld] = a.neu;
        await db.einheit.update({ where: { id: einheitId }, data: daten });
      }
      if (z.beenden) await db.mietverhaeltnis.update({ where: { id: z.beenden.id }, data: { ende: alsDbDatum(z.beenden.ende) } });
      if (z.aktualisieren) {
        const daten: Record<string, unknown> = {};
        for (const a of z.aktualisieren.aenderungen) {
          if (a.feld === "beginn" || a.feld === "ende" || a.feld === "letzteMieterhoehung") daten[a.feld] = a.neu ? alsDbDatum(a.neu) : null;
          else if (a.feld === "rueckstand") {
            daten.rueckstand = a.neu;
            daten.rueckstandStichtag = alsDbDatum(stand);
          } else daten[a.feld] = a.neu;
        }
        await db.mietverhaeltnis.update({ where: { id: z.aktualisieren.id }, data: daten });
      }
      if (z.anlegen && einheitId) {
        const n = z.anlegen;
        await db.mietverhaeltnis.create({
          data: {
            einheitId,
            mieterId: await mieterId(n.mieterName, n.mieterId),
            beginn: alsDbDatum(n.beginn),
            ende: n.ende ? alsDbDatum(n.ende) : null,
            sollMiete: n.sollMiete,
            istMiete: n.istMiete,
            rueckstand: n.rueckstand,
            rueckstandStichtag: dezimal(n.rueckstand).greaterThan(0) ? alsDbDatum(stand) : null,
            letzteMieterhoehung: n.letzteMieterhoehung ? alsDbDatum(n.letzteMieterhoehung) : null,
          } as never,
        });
      }
    }
    h.fundstelle(null);
    // Jede übernommene Liste wird zusätzlich als eigener Stand gespeichert (nie überschrieben).
    const fehlerZeilen = new Set(plan.zeilen.filter((z) => z.aktion === "fehler").map((z) => z.zeile));
    const zeilen = await standZeilenAusListe(db, haus.id, liste.zeilen.filter((z) => !fehlerZeilen.has(z.zeile)), stand, liste.spalten.includes("rueckstand"));
    await legeStandAn(db, { hausId: haus.id, stichtag: stand, art: "VOLLSTAENDIG", quelle: datei.dateiname, importvorgangId: h.vorgangId, erstelltVon: k.benutzerName }, zeilen);
    if (optionen.nurStand) return { zahlen: { aeltereFassung: liste.zeilen.length - fehlerZeilen.size } };
    const abgewaehlt = plan.zeilen.filter((z) => z.aktion !== "fehler" && z.aktion !== "unveraendert" && optionen.ohneZeilen?.has(z.zeile)).length;
    if (abgewaehlt > 0) {
      const gewaehlt = zaehlePlan(plan.zeilen.filter((z) => !optionen.ohneZeilen!.has(z.zeile)));
      return { zahlen: { ...gewaehlt, abgelehnt: abgewaehlt }, status: "TEILWEISE_ABGELEHNT" };
    }
    return { zahlen: anzahl, status: anzahl.fehler > 0 ? "TEILWEISE_ABGELEHNT" : "UEBERNOMMEN" };
    },
  );
}
