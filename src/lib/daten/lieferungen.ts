import "server-only";
/**
 * Lieferungen (Daten → Lieferungen): je Hausverwaltung und Haus die monatlichen Lieferungen (Mieterliste,
 * HV-Bericht, Kontoauszug des HV-Kontos) der letzten sechs Monate, dazu die wiederkehrenden Pflichtdokumente
 * (Dokumentvorgaben) je Bank/Kredit und je Gesellschaft. Alles in wenigen Abfragen für den sichtbaren Ausschnitt.
 */
import type { Kontext } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { idFilter, sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { alsDbDatum, heute, isoDatum, type IsoDatum } from "@/lib/datum";
import type { Vorschlag } from "@/lib/einspielen/vorschlag";
import { LIEFER_ARTEN, fehlendeAus, hvZelle, letzteMonate, monatVon, monatsAnfang, vorgabeZelle, zugeordnetIm, type Fehlend, type Fund, type LieferArt, type LieferZelle, type Monat } from "@/lib/lieferungen";
import { ladeCheckliste } from "./dokumente";

export type HvZeile = { hausId: string; haus: string; art: LieferArt; noetig: boolean; zellen: LieferZelle[] };
export type HvBlock = { id: string; name: string; email: string | null; ansprechpartner: string | null; haeuser: Array<{ id: string; name: string }>; zeilen: HvZeile[]; fehlend: Fehlend[]; erwartung: Record<string, boolean> };
export type VorgabeZeile = { objektId: string; objekt: string; unter: string | null; href: string; vorgabe: string; zellen: LieferZelle[] };
export type Lieferungen = { stichtag: IsoDatum; monate: Monat[]; hausverwaltungen: HvBlock[]; banken: Array<{ name: string; zeilen: VorgabeZeile[] }>; gesellschaften: VorgabeZeile[]; fehlt: number; wartet: number };

const schluessel = (...teile: string[]) => teile.join("|");
/** Art im Einspiel-Fenster → Lieferart (der Kontoauszug des HV-Kontos hat dort keine eigene Art) */
const EINSPIEL_ART: Record<string, LieferArt> = { MIETERLISTE: "MIETERLISTE", HV_BERICHT: "HV_BERICHT" };

export async function ladeLieferungen(kontext: Kontext, e: { nurHv?: string } = {}): Promise<Lieferungen> {
  const { db } = kontext;
  const stichtag = heute();
  const monate = letzteMonate(stichtag, 6);
  const aktuell = monatVon(stichtag);
  const ab = alsDbDatum(monatsAnfang(monate[0]));
  const sicht = await sichtbarkeit(kontext);
  const hausWo = idFilter(sicht.hausIds);

  const hvs = await db.hausverwaltung.findMany({
    where: { id: e.nurHv, zuordnungen: { some: { hausId: hausWo } } },
    orderBy: { name: "asc" },
    select: { id: true, name: true, email: true, ansprechpartner: true, zuordnungen: { where: { hausId: hausWo }, select: { hausId: true, von: true, bis: true, haus: { select: { bezeichnung: true } } } } },
  });
  const hausIds = [...new Set(hvs.flatMap((h) => h.zuordnungen.map((z) => z.hausId)))];
  const [erwartungen, staende, berichte, konten, offene] = await Promise.all([
    db.liefererwartung.findMany({ where: { hausId: { in: hausIds } }, select: { hausverwaltungId: true, hausId: true, art: true, noetig: true } }),
    db.mieterstand.findMany({ where: { hausId: { in: hausIds }, art: "VOLLSTAENDIG", stichtag: { gte: ab } }, select: { hausId: true, stichtag: true, importvorgangId: true } }),
    db.importvorgang.findMany({
      where: { art: "HV_BERICHT", hausId: { in: hausIds }, status: { in: ["UEBERNOMMEN", "TEILWEISE_ABGELEHNT"] }, rueckgaengigAm: null, rueckgaengigVonId: null, OR: [{ stand: { gte: ab } }, { stand: null, erstelltAm: { gte: ab } }] },
      select: { id: true, hausId: true, stand: true, erstelltAm: true },
    }),
    db.hvKonto.findMany({ where: { hausId: { in: hausIds }, aufgeloestAm: null }, select: { hausId: true, staende: { where: { stichtag: { gte: ab }, hvAusleseId: null }, select: { stichtag: true } } } }),
    darf(kontext.rechte, "einspielen", "lesen") && sicht.hausIds === "alle"
      ? db.einspielnachricht.findMany({ where: { status: { in: ["OFFEN", "RUECKFRAGE"] }, eingangId: { not: null }, OR: [{ sitzung: { benutzerId: null } }, { sitzung: { benutzerId: kontext.benutzer.id } }] }, orderBy: { erstelltAm: "desc" }, take: 500, select: { id: true, sitzungId: true, erstelltAm: true, vorschlag: true } })
      : [],
  ]);

  const noetig = new Map(erwartungen.map((x) => [schluessel(x.hausverwaltungId, x.hausId, x.art), x.noetig]));
  const geliefert = new Map<string, Fund[]>();
  const merke = (karte: Map<string, Fund[]>, hausId: string, art: LieferArt, datum: IsoDatum, href: string | null) => {
    const k = schluessel(hausId, art, monatVon(datum));
    karte.set(k, [...(karte.get(k) ?? []), { datum, href }]);
  };
  for (const s of staende) merke(geliefert, s.hausId, "MIETERLISTE", isoDatum(s.stichtag), s.importvorgangId ? `/importe/${s.importvorgangId}` : `/haeuser/${s.hausId}`);
  for (const b of berichte) if (b.hausId) merke(geliefert, b.hausId, "HV_BERICHT", isoDatum(b.stand ?? b.erstelltAm), `/importe/${b.id}`);
  const mitKonto = new Set<string>();
  for (const k of konten) {
    mitKonto.add(k.hausId);
    for (const s of k.staende) merke(geliefert, k.hausId, "KONTOAUSZUG_HV", isoDatum(s.stichtag), `/haeuser/${k.hausId}`);
  }
  const wartet = new Map<string, Fund[]>();
  for (const n of offene) {
    const v = n.vorschlag as unknown as Vorschlag | null;
    const art = v ? EINSPIEL_ART[v.erkennung.art.art] : undefined;
    const objekt = v?.erkennung.objekt.objekt;
    if (!v || !art || objekt?.art !== "haus") continue;
    merke(wartet, objekt.id, art, v.erkennung.stichtag?.datum ?? isoDatum(n.erstelltAm), `/einspielen?sitzung=${n.sitzungId}#karte-${n.id}`);
  }

  const hausverwaltungen = hvs.map((hv): HvBlock => {
    const jeHaus = new Map<string, { name: string; zeiten: Array<{ von: IsoDatum; bis: IsoDatum | null }> }>();
    for (const z of hv.zuordnungen) {
      const h = jeHaus.get(z.hausId) ?? { name: z.haus.bezeichnung, zeiten: [] };
      h.zeiten.push({ von: isoDatum(z.von), bis: isoDatum(z.bis) });
      jeHaus.set(z.hausId, h);
    }
    // Nur Häuser, die im gezeigten Zeitraum zu dieser Hausverwaltung gehörten
    const haeuser = [...jeHaus.entries()].filter(([, h]) => monate.some((m) => zugeordnetIm(m, h.zeiten))).sort((a, b) => a[1].name.localeCompare(b[1].name, "de"));
    const erwartung: Record<string, boolean> = {};
    const zeilen = haeuser.flatMap(([hausId, h]) =>
      LIEFER_ARTEN.map((art): HvZeile => {
        const erwartet = noetig.get(schluessel(hv.id, hausId, art)) ?? true;
        erwartung[`${hausId}:${art}`] = erwartet;
        return {
          hausId,
          haus: h.name,
          art,
          noetig: erwartet,
          zellen: monate.map((monat) =>
            hvZelle({
              monat,
              aktuellerMonat: aktuell,
              zugeordnet: zugeordnetIm(monat, h.zeiten),
              noetig: erwartet,
              kontoFehlt: art === "KONTOAUSZUG_HV" && !mitKonto.has(hausId),
              geliefert: geliefert.get(schluessel(hausId, art, monat)) ?? [],
              wartet: wartet.get(schluessel(hausId, art, monat)) ?? [],
            }),
          ),
        };
      }),
    );
    return { id: hv.id, name: hv.name, email: hv.email, ansprechpartner: hv.ansprechpartner, haeuser: haeuser.map(([id, h]) => ({ id, name: h.name })), zeilen, fehlend: fehlendeAus(zeilen), erwartung };
  });

  // Wiederkehrende Pflichtdokumente (mit Gültigkeit) je Kredit (nach Bank) und je Gesellschaft
  let banken: Lieferungen["banken"] = [];
  let gesellschaften: VorgabeZeile[] = [];
  if (!e.nurHv && darf(kontext.rechte, "dokumente", "lesen")) {
    const liste = await ladeCheckliste(kontext);
    const zeilenVon = (bezug: "KREDIT" | "GESELLSCHAFT") =>
      liste.zeilen
        .filter((z) => z.objekt.bezug === bezug)
        .flatMap((z) =>
          z.zellen
            .filter((c) => c.vorgabe.gueltigMonate !== null)
            .map((c): VorgabeZeile => ({ objektId: z.objekt.id, objekt: z.objekt.name, unter: z.objekt.unter, href: z.objekt.href, vorgabe: c.vorgabe.name, zellen: monate.map((monat) => vorgabeZelle({ monat, heute: stichtag, status: c.bewertung.status, datum: c.bewertung.datum, gueltigBis: c.bewertung.gueltigBis, href: z.objekt.href })) })),
        );
    const jeBank = new Map<string, VorgabeZeile[]>();
    for (const z of zeilenVon("KREDIT")) jeBank.set(z.unter ?? "", [...(jeBank.get(z.unter ?? "") ?? []), z]);
    banken = [...jeBank.entries()].sort((a, b) => a[0].localeCompare(b[0], "de")).map(([name, zeilen]) => ({ name, zeilen }));
    gesellschaften = zeilenVon("GESELLSCHAFT");
  }

  const alle = [...hausverwaltungen.flatMap((h) => h.zeilen), ...banken.flatMap((b) => b.zeilen), ...gesellschaften].flatMap((z) => z.zellen);
  return { stichtag, monate, hausverwaltungen, banken, gesellschaften, fehlt: alle.filter((c) => c.status === "fehlt").length, wartet: alle.filter((c) => c.status === "wartet").length };
}

/** Erwartungen einer Hausverwaltung speichern: je Haus und Art „nötig“ oder „nicht nötig“. Nur Abweichungen von der Regel bleiben als Zeile. */
export async function speichereErwartungen(kontext: Kontext, hausverwaltungId: string, wahl: Array<{ hausId: string; art: LieferArt; noetig: boolean }>): Promise<void> {
  for (const w of wahl) {
    const da = await kontext.db.liefererwartung.findFirst({ where: { hausverwaltungId, hausId: w.hausId, art: w.art }, select: { id: true, noetig: true } });
    if (w.noetig && da) await kontext.db.liefererwartung.delete({ where: { id: da.id } });
    else if (!w.noetig && !da) await kontext.db.liefererwartung.create({ data: { hausverwaltungId, hausId: w.hausId, art: w.art, noetig: false, geaendertVon: kontext.benutzer.name } as never });
  }
}
