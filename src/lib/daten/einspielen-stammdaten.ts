import "server-only";
import { fuelle, type Texte } from "@/i18n";
import { darf, type Bereich } from "@/lib/auth/rechte";
import { alsDbDatum, isoDatum, type IsoDatum } from "@/lib/datum";
import type { MandantDb } from "@/lib/db/mandant";
import type { VorschlagZeile } from "@/lib/einspielen/vorschlag";
import type { Formatierer } from "@/lib/format";
import { EingabeFehler } from "@/lib/eingabe-fehler";
import {
  STAMM_BLAETTER,
  STAMM_FELDER,
  blattAusName,
  erkenneStammBlatt,
  leseStammdaten,
  planeStammdaten,
  stammSpaltenNachricht,
  waehleStammdaten,
  wahlSchluessel,
  type GelesenesBlatt,
  type GeplanteZeile,
  type StammBestand,
  type StammBlatt,
  type StammFehler,
  type StammZiel,
  type StammZuordnung,
  type TabellenBlatt,
} from "@/lib/import/stammdaten";
import { kopfKandidat } from "@/lib/import/spalten-zuordnung";
import { KiFehler, fuehreStammSpaltenDurch, kiModus } from "@/lib/ki-claude";
import { herkunftVon, zeile, type Adapter, type PlanEingabe, type Teilvorschlag } from "./einspielen-arten";
import { leseTabellenText } from "./einspielen-lesen";
import { fuehreImportDurch, fundstelleZeile } from "./importvorgang";

/**
 * Stammdaten-Ersteinrichtung im Fenster „Daten einspielen“: die Excel-Vorlage (ein Blatt je Objektart) oder eine
 * beliebige Liste. Gelesen wird vom Parser (`src/lib/import/stammdaten.ts`); die KI schlägt höchstens vor, welche
 * Spalte welches Feld ist. Angelegt wird in einem Importvorgang in der Reihenfolge Gesellschaften, Hausverwaltungen,
 * Häuser, Einheiten, Kredite, Zuordnungen, Beteiligte, Verkehrswerte, HV-Konten. Vorhandenes wird nie geändert.
 */

/** Schreibrecht, das ein Blatt zusätzlich braucht */
const BLATT_RECHT: Record<StammBlatt, Bereich> = {
  gesellschaften: "gesellschaften",
  hausverwaltungen: "haeuser",
  haeuser: "haeuser",
  einheiten: "haeuser",
  kredite: "gesellschaften",
  kreditHaus: "gesellschaften",
  beteiligte: "gesellschaften",
  verkehrswerte: "bewertung",
  hvKonten: "haeuser",
};

/** Tabelle, an der die Herkunft je Feld (Blatt, Zelle, Zitat) festgehalten wird; null = ohne eigene Felder mit ⓘ */
const BLATT_TABELLE: Record<StammBlatt, string> = {
  gesellschaften: "Gesellschaft",
  hausverwaltungen: "Hausverwaltung",
  haeuser: "Haus",
  einheiten: "Einheit",
  kredite: "Kredit",
  kreditHaus: "KreditHaus",
  beteiligte: "Gesellschafter",
  verkehrswerte: "Verkehrswert",
  hvKonten: "HvKonto",
};

const MAX_KI_BLAETTER = 3;
const MAX_FRAGEN = 12;

export async function ladeStammBestand(db: MandantDb): Promise<StammBestand> {
  const [gesellschaften, hausverwaltungen, haeuser, einheiten, kredite, kreditHaus, beteiligte, verkehrswerte, hvKonten] = await Promise.all([
    db.gesellschaft.findMany({ select: { id: true, name: true, registernummer: true } }),
    db.hausverwaltung.findMany({ select: { id: true, name: true } }),
    db.haus.findMany({ select: { id: true, bezeichnung: true, strasse: true, plz: true, gesellschaftId: true } }),
    db.einheit.findMany({ select: { id: true, hausId: true, bezeichnung: true } }),
    db.kredit.findMany({ select: { id: true, bezeichnung: true, kreditnummer: true, iban: true, gesellschaftId: true } }),
    db.kreditHaus.findMany({ select: { kreditId: true, hausId: true } }),
    db.gesellschafter.findMany({ select: { gesellschaftId: true, name: true } }),
    db.verkehrswert.findMany({ select: { hausId: true, stichtag: true } }),
    db.hvKonto.findMany({ select: { hausId: true, iban: true } }),
  ]);
  return { gesellschaften, hausverwaltungen, haeuser, einheiten, kredite, kreditHaus, beteiligte, verkehrswerte: verkehrswerte.map((v) => ({ hausId: v.hausId, stichtag: isoDatum(v.stichtag) })), hvKonten };
}

type Zuordnungen = Partial<Record<StammBlatt, StammZuordnung>>;
const ausJson = <T>(roh: unknown, leer: T): T => {
  if (typeof roh !== "string" || !roh) return leer;
  try {
    const w = JSON.parse(roh) as unknown;
    return w && typeof w === "object" ? (w as T) : leer;
  } catch {
    return leer;
  }
};

type Gelesen = {
  gelesen: GelesenesBlatt[];
  nichtErkannt: string[];
  zuordnungen: Zuordnungen;
  plan: GeplanteZeile[];
  kiGenutzt: number;
  kiModell: string | null;
  kiLage: "nichtNoetig" | "genutzt" | "nichtVerfuegbar" | "grenze" | "fehler";
};

type Quelle = TabellenBlatt & { als?: StammBlatt };

/** Blätter, die der Parser nicht selbst erkennt, bekommen ihr Blatt aus einer bestätigten Spaltenzuordnung. */
const mitZuordnung = (quelle: Quelle[], zuordnungen: Zuordnungen): Quelle[] =>
  quelle.map((b) => (b.als || erkenneStammBlatt(b) ? b : { ...b, als: STAMM_BLAETTER.find((x) => zuordnungen[x] && passt(b, x, zuordnungen[x]!)) }));

/** Liest die Datei, fragt bei unerkannten Spalten höchstens einmal je Blatt die KI nach der Zuordnung und plant. */
async function leseVor(e: PlanEingabe, mitKi: boolean): Promise<Gelesen> {
  const { kontext, t } = e;
  const format = e.erkennung.format === "csv" ? "csv" : "xlsx";
  const { blaetter } = await leseTabellenText(e.eingang.daten, format);
  // Eine CSV-Datei hat keinen Blattnamen: Der Dateiname hilft wie ein Blattname („Kreditübersicht.csv“).
  const dateiName = e.eingang.dateiname.replace(/\.[a-z0-9]{2,5}$/i, "");
  const quelle: Quelle[] = blaetter.map((b) => (b.blatt === null && !erkenneStammBlatt(b) ? { ...b, als: blattAusName(dateiName) ?? undefined } : b));
  const zuordnungen = ausJson<Zuordnungen>(e.bisher?.angaben.stammZuordnung, {});
  let { gelesen, nichtErkannt } = leseMitVorschlag(mitZuordnung(quelle, zuordnungen), zuordnungen);
  let kiGenutzt = 0;
  let kiModell: string | null = null;
  let kiLage: Gelesen["kiLage"] = "nichtNoetig";
  const offen = quelle.filter((b) => {
    const g = gelesen.find((x) => x.blattName === b.blatt);
    return g ? g.fehlendeSpalten.length > 0 : b.blatt === null || nichtErkannt.includes(b.blatt);
  });
  if (offen.length > 0 && mitKi) {
    if (kiModus() !== "claude" || e.ki === "nichtVerfuegbar") kiLage = "nichtVerfuegbar";
    else if (e.ki === "grenze") kiLage = "grenze";
    else {
      const feldName = (blatt: StammBlatt, feld: string) => (t.stammdaten.felder[blatt] as Record<string, string>)[feld] ?? feld;
      for (const b of offen.slice(0, MAX_KI_BLAETTER)) {
        const kopf = kopfKandidat(b.zeilen, {});
        if (!kopf) continue;
        kiGenutzt++;
        try {
          const a = await fuehreStammSpaltenDurch(stammSpaltenNachricht(b, feldName), b.zeilen[kopf.index] ?? [], t);
          kiModell = a.modell;
          kiLage = "genutzt";
          // Je Blatt der Vorlage eine Zuordnung; ob sie trägt, entscheidet danach der Parser (alle Pflichtspalten).
          if (a.ergebnis && !zuordnungen[a.ergebnis.blatt]) zuordnungen[a.ergebnis.blatt] = a.ergebnis.zuordnung;
        } catch (fehler) {
          if (!(fehler instanceof KiFehler)) console.error(fehler);
          kiLage = "fehler";
        }
      }
      ({ gelesen, nichtErkannt } = leseMitVorschlag(mitZuordnung(quelle, zuordnungen), zuordnungen));
    }
  }
  const wahl = ausJson<Record<string, string>>(e.bisher?.angaben.stammWahl, {});
  const plan = planeStammdaten(gelesen.filter((x) => x.fehlendeSpalten.length === 0), await ladeStammBestand(kontext.db), wahl);
  return { gelesen, nichtErkannt, zuordnungen, plan, kiGenutzt, kiModell, kiLage };
}

/** Stehen alle Spalten der Zuordnung in der Kopfzeile dieses Blatts? */
function passt(b: TabellenBlatt, blatt: StammBlatt, zuordnung: StammZuordnung): boolean {
  const kopf = kopfKandidat(b.zeilen, {});
  if (!kopf) return false;
  const namen = new Set(kopf.spalten.map((s) => s.schluessel));
  return Object.keys(zuordnung).every((n) => namen.has(n));
}

/** Wie `leseStammdaten`, aber Blätter mit `als` werden als dieses Blatt gelesen (Vorschlag der KI, vom Parser bestätigt). */
function leseMitVorschlag(blaetter: Quelle[], zuordnungen: Zuordnungen) {
  const fest = blaetter.filter((b) => !b.als);
  const { gelesen, nichtErkannt } = leseStammdaten(fest, zuordnungen);
  const offen = [...nichtErkannt];
  for (const b of blaetter.filter((x) => x.als)) {
    const einzeln = leseStammdaten([{ blatt: BLATT_VORLAGE[b.als!], zeilen: b.zeilen }], zuordnungen).gelesen[0];
    const frei = !gelesen.some((g) => g.blatt === b.als);
    if (einzeln && frei) gelesen.push({ ...einzeln, blattName: b.blatt, zeilen: einzeln.zeilen.map((z) => ({ ...z, blattName: b.blatt })) });
    else if (b.blatt) offen.push(b.blatt);
  }
  return { gelesen, nichtErkannt: [...new Set(offen)] };
}

/** Blattname, an dem der Parser das Blatt sicher erkennt (für Blätter, die erst die Zuordnung benennt) */
const BLATT_VORLAGE: Record<StammBlatt, string> = { gesellschaften: "Gesellschaften", hausverwaltungen: "Hausverwaltungen", haeuser: "Haeuser", einheiten: "Einheiten", kredite: "Kredite", kreditHaus: "KreditHaus", beteiligte: "Beteiligte", verkehrswerte: "Verkehrswerte", hvKonten: "HvKonten" };

function wertText(blatt: StammBlatt, feld: string, wert: string, t: Texte, f: Formatierer): string {
  const def = STAMM_FELDER[blatt].find((x) => x.feld === feld);
  if (!def) return wert;
  if (def.typ === "betrag") return f.betrag(wert);
  if (def.typ === "prozent") return f.prozent(wert, 3);
  if (def.typ === "zahl") return f.zahl(wert, 2);
  if (def.typ === "datum") return f.datum(wert as IsoDatum);
  if (def.typ === "auswahl") return (t.stammdaten.auswahl as Record<string, string>)[wert] ?? wert;
  return wert;
}

function fehlerText(blatt: StammBlatt, x: StammFehler, t: Texte): string {
  const ts = t.stammdaten;
  const feld = (ts.felder[blatt] as Record<string, string>)[x.feld] ?? x.feld;
  return fuelle(ts.fehler[x.grund], { feld, wert: x.wert ?? "", kandidaten: (x.kandidaten ?? []).map((k) => k.name).join(", ") });
}

const zielText = (z: StammZiel, t: Texte) => (z.art === "bestand" ? fuelle(t.stammdaten.zielBestand, { name: z.name }) : fuelle(t.stammdaten.zielDatei, { name: z.name }));

function alsVorschlagZeile(p: GeplanteZeile, e: PlanEingabe, darfBlatt: boolean): VorschlagZeile {
  const { t, f } = e;
  const ts = t.stammdaten;
  const felder = ts.felder[p.blatt] as Record<string, string>;
  const teile = STAMM_FELDER[p.blatt].flatMap((d) => {
    const w = p.werte[d.feld];
    if (w === null || w === undefined) return [];
    const verweis = p.verweise[d.feld];
    const text = verweis ? zielText(verweis, t) : wertText(p.blatt, d.feld, w, t, f);
    return [`${felder[d.feld] ?? d.feld}: ${text}${p.abgeleitet?.includes(d.feld) ? ` (${ts.abgeleitet})` : ""}`];
  });
  const basis = {
    schluessel: p.schluessel,
    bezeichnung: `${ts.einzahl[p.blatt]}: ${(p.blatt === "verkehrswerte" && p.werte.stichtag ? [p.werte.haus, f.datum(p.werte.stichtag as IsoDatum)].filter(Boolean).join(" · ") : p.name) || t.allgemein.unbekannt}`,
    feld: ts.anlegen,
    neu: teile.join("; ") || null,
    fundstelle: fundstelleZeile(t, p.blattName, p.zeile),
    zitat: p.roh || null,
  };
  if (p.status === "fehler") return zeile({ ...basis, gruppe: "fehler", hinweis: p.fehler.map((x) => fehlerText(p.blatt, x, t)).join(" ") });
  if (p.status === "vorhanden") return zeile({ ...basis, gruppe: "unveraendert", feld: ts.vorhanden, hinweis: fuelle(ts.dublette[p.dubletteUeber ?? "name"], {}) });
  if (!darfBlatt) return zeile({ ...basis, gruppe: "fehler", hinweis: fuelle(t.einspielen.hindernisse.keinRecht, { bereich: t.rechte.bereiche[BLATT_RECHT[p.blatt]] }) });
  const hinweise = [p.blatt === "kredite" && !p.werte.zahlweise ? ts.zahlweiseStandard : null].filter(Boolean);
  return zeile({ ...basis, gruppe: "neu", fall: "NEU", hinweis: hinweise.join(" ") || null });
}

export const stammdaten: Adapter = {
  recht: "haeuser",
  async plane(e): Promise<Teilvorschlag> {
    const { kontext, t } = e;
    const ts = t.stammdaten;
    // Anlegen und Dubletten-Abgleich brauchen den ganzen Bestand: nur ohne eingeschränkten Datenumfang.
    const basis = kontext.umfang.basis;
    if (basis.hausIds !== "alle" || basis.gesellschaftIds !== "alle") return { zeilen: [], angaben: {}, hindernis: "keinRecht", hindernisWerte: { bereich: ts.ganzerBestand } };
    const g = await leseVor(e, true);
    const angaben: Teilvorschlag["angaben"] = {
      stammZuordnung: Object.keys(g.zuordnungen).length ? JSON.stringify(g.zuordnungen) : null,
      stammWahl: typeof e.bisher?.angaben.stammWahl === "string" ? e.bisher.angaben.stammWahl : null,
      stammKi: g.kiLage,
      modell: g.kiModell,
    };
    const kiGenutzt = g.kiGenutzt > 0;
    const fehlend = g.gelesen.filter((x) => x.fehlendeSpalten.length > 0);
    if (g.gelesen.length === 0 || g.gelesen.every((x) => x.fehlendeSpalten.length > 0)) {
      const spalten = fehlend.length
        ? fehlend.map((x) => `${ts.blaetter[x.blatt]}: ${x.fehlendeSpalten.map((s) => (ts.felder[x.blatt] as Record<string, string>)[s] ?? s).join(", ")}`).join("; ")
        : ts.keinBlatt;
      return { zeilen: [], angaben, hindernis: "nichtLesbar", hindernisWerte: { grund: fuelle(ts.spaltenFehlen, { spalten, ki: ts.kiLage[g.kiLage] }) }, kiGenutzt };
    }
    const rechte = new Map(STAMM_BLAETTER.map((b) => [b, darf(kontext.rechte, BLATT_RECHT[b], "schreiben")]));
    const zeilen = g.plan.map((p) => alsVorschlagZeile(p, e, rechte.get(p.blatt) ?? false));
    // Rückfragen: mehrdeutige Verweise mit ihren Kandidaten (die Antwort kommt über „Zuordnung ändern“).
    const fragen = g.plan
      .flatMap((p) => p.fehler.filter((x) => x.grund === "mehrdeutig" && x.kandidaten?.length).map((x) => ({ schluessel: wahlSchluessel(p.schluessel, x.feld), text: fuelle(ts.frage, { zeile: `${ts.einzahl[p.blatt]} ${p.name}`, feld: (ts.felder[p.blatt] as Record<string, string>)[x.feld] ?? x.feld, wert: x.wert ?? "" }), kandidaten: x.kandidaten! })))
      .slice(0, MAX_FRAGEN);
    if (fragen.length > 0) angaben.stammFragen = JSON.stringify(fragen);
    const hinweise = [
      ...fehlend.map((x) => fuelle(ts.blattOhneSpalten, { blatt: x.blattName ?? ts.blaetter[x.blatt], spalten: x.fehlendeSpalten.map((s) => (ts.felder[x.blatt] as Record<string, string>)[s] ?? s).join(", ") })),
      ...(g.nichtErkannt.length ? [fuelle(ts.blattNichtErkannt, { blaetter: g.nichtErkannt.join(", ") })] : []),
      ...g.gelesen.filter((x) => x.unbekannteSpalten.length > 0).map((x) => fuelle(ts.spaltenIgnoriert, { blatt: x.blattName ?? ts.blaetter[x.blatt], spalten: x.unbekannteSpalten.slice(0, 8).join(", ") })),
    ];
    if (hinweise.length > 0) angaben.stammHinweise = hinweise.join(" ").slice(0, 900);
    return { zeilen, angaben, kiGenutzt };
  },

  async uebernimm(e) {
    const { kontext, t } = e;
    const ts = t.stammdaten;
    const g = await leseVor({ ...e, bisher: { angaben: e.plan.angaben } }, false);
    const erlaubt = new Set(e.plan.zeilen.filter((z) => z.gruppe === "neu").map((z) => z.schluessel));
    const { anlegen, entfallen } = waehleStammdaten(g.plan, new Set([...e.wahl.gewaehlt].filter((s) => erlaubt.has(s))));
    if (entfallen.length > 0) throw new EingabeFehler(fuelle(ts.abhaengig, { zeilen: entfallen.slice(0, 5).map((p) => `${ts.einzahl[p.blatt]} ${p.name}`).join(", ") }));
    if (anlegen.length === 0) throw new EingabeFehler(t.einspielen.fehler.nichtsGewaehlt);
    const abgewaehlt = g.plan.filter((p) => p.status === "neu").length - anlegen.length;
    const dublette = g.plan.filter((p) => p.status === "vorhanden").length;
    const v = await fuehreImportDurch(kontext, { art: "STAMMDATEN", ...herkunftVon(e), dateiname: e.eingang.dateiname, eingangId: e.eingang.id, original: { dokumentId: e.dokumentId } }, t, async (db, h) => {
      const ids = new Map<string, string>();
      const id = (p: GeplanteZeile, feld: string): string => {
        const zl = p.verweise[feld];
        const wert = zl?.art === "bestand" ? zl.id : zl ? ids.get(zl.schluessel) : undefined;
        if (!wert) throw new EingabeFehler(t.einspielen.fehler.vorschlagVeraltet);
        return wert;
      };
      const optional = (p: GeplanteZeile, feld: string) => (p.verweise[feld] ? id(p, feld) : null);
      const datum = (w: string | null) => (w ? alsDbDatum(w as IsoDatum) : null);
      const zahlen: Record<string, number> = {};
      const fassungen: unknown[] = [];
      for (const p of anlegen) {
        const w = p.werte;
        h.fundstelle(fundstelleZeile(t, p.blattName, p.zeile));
        let neu: { id: string } | null = null;
        switch (p.blatt) {
          case "gesellschaften":
            neu = await db.gesellschaft.create({ data: { name: w.name, rechtsform: w.rechtsform, registernummer: w.registernummer, steuernummer: w.steuernummer, notiz: w.notiz } as never, select: { id: true } });
            break;
          case "hausverwaltungen":
            neu = await db.hausverwaltung.create({ data: { name: w.name, ansprechpartner: w.ansprechpartner, email: w.email, telefon: w.telefon } as never, select: { id: true } });
            break;
          case "haeuser": {
            neu = await db.haus.create({ data: { gesellschaftId: id(p, "gesellschaft"), bezeichnung: w.bezeichnung, strasse: w.strasse, plz: w.plz, ort: w.ort, stadtteil: w.stadtteil, kaufpreis: w.kaufpreis, kaufdatum: datum(w.kaufdatum) } as never, select: { id: true } });
            const hv = optional(p, "hausverwaltung");
            if (hv && w.verwaltetSeit) await db.hausverwaltungZuordnung.create({ data: { hausId: neu.id, hausverwaltungId: hv, von: alsDbDatum(w.verwaltetSeit as IsoDatum) } as never });
            break;
          }
          case "einheiten":
            neu = await db.einheit.create({ data: { hausId: id(p, "haus"), bezeichnung: w.bezeichnung, art: w.art, flaeche: w.flaeche, lage: w.lage, erwarteteMiete: w.erwarteteMiete } as never, select: { id: true } });
            break;
          case "kredite":
            neu = await db.kredit.create({
              data: {
                gesellschaftId: id(p, "gesellschaft"),
                bezeichnung: w.bezeichnung,
                bank: w.bank,
                kreditnummer: w.kreditnummer,
                iban: w.iban,
                ursprungsbetrag: w.ursprungsbetrag,
                auszahlungsdatum: datum(w.auszahlungsdatum),
                zinsArt: w.zinsArt,
                sollzins: w.sollzins,
                referenzzins: w.referenzzins,
                marge: w.marge,
                zinsbindungBis: datum(w.zinsbindungBis),
                laufzeitBis: datum(w.laufzeitBis),
                tilgungsart: w.tilgungsart,
                anfaenglicheTilgung: w.anfaenglicheTilgung,
                ratenbetrag: w.ratenbetrag,
                ...(w.zahlweise ? { zahlweise: w.zahlweise } : {}),
              } as never,
              select: { id: true },
            });
            break;
          case "kreditHaus":
            neu = await db.kreditHaus.create({ data: { kreditId: id(p, "kredit"), hausId: id(p, "haus"), anteilProzent: w.anteilProzent } as never, select: { id: true } });
            break;
          case "beteiligte":
            neu = await db.gesellschafter.create({ data: { gesellschaftId: id(p, "gesellschaft"), name: w.name, beteiligungProzent: w.beteiligungProzent, gewinnanteilProzent: w.gewinnanteilProzent } as never, select: { id: true } });
            break;
          case "verkehrswerte":
            neu = await db.verkehrswert.create({ data: { hausId: id(p, "haus"), wert: w.wert, stichtag: alsDbDatum(w.stichtag as IsoDatum), quelle: w.quelle ?? fuelle(ts.quelleDatei, { datei: e.eingang.dateiname }) } as never, select: { id: true } });
            break;
          case "hvKonten":
            neu = await db.hvKonto.create({ data: { hausId: id(p, "haus"), hausverwaltungId: optional(p, "hausverwaltung"), bezeichnung: w.bezeichnung, bank: w.bank, iban: w.iban, mindestbestand: w.mindestbestand, mindestbestandQuelle: w.mindestbestand ? fuelle(ts.quelleDatei, { datei: e.eingang.dateiname }) : null } as never, select: { id: true } });
            break;
        }
        if (!neu) continue;
        ids.set(p.schluessel, neu.id);
        zahlen[p.blatt] = (zahlen[p.blatt] ?? 0) + 1;
        // Herkunft je Wert: Blatt, Zelle und wörtlicher Inhalt der Zelle (für ⓘ am Wert).
        for (const [feld, zelle] of Object.entries(p.zellen)) {
          if (p.verweise[feld] || feld === "verwaltetSeit" || feld === "hausverwaltung") continue;
          fassungen.push({
            tabelle: BLATT_TABELLE[p.blatt],
            datensatzId: neu.id,
            feld,
            wert: w[feld],
            stichtag: p.blatt === "verkehrswerte" && w.stichtag ? alsDbDatum(w.stichtag as IsoDatum) : null,
            status: "AKTUELL",
            dokumentId: e.dokumentId,
            fundstelle: fuelle(ts.fundstelleZelle, { blatt: p.blattName ?? ts.blaetter[p.blatt], zelle: zelle.adresse }).slice(0, 300),
            zitat: zelle.text,
            importvorgangId: h.vorgangId,
            benutzerId: kontext.benutzer.id,
          });
        }
      }
      h.fundstelle(null);
      for (let i = 0; i < fassungen.length; i += 500) await db.wertfassung.createMany({ data: fassungen.slice(i, i + 500) as never });
      return { zahlen: { ...Object.fromEntries(STAMM_BLAETTER.filter((b) => zahlen[b]).map((b) => [`stamm_${b}`, zahlen[b]])), ...(dublette ? { dublette } : {}), ...(abgewaehlt ? { abgelehnt: abgewaehlt } : {}) }, status: abgewaehlt ? "TEILWEISE_ABGELEHNT" : "UEBERNOMMEN" };
    });
    return v;
  },
};
