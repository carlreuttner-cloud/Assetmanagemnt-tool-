import { istProzentKennzahl } from "@/lib/kredit";
import "server-only";
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n";
import type { Kontext } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { idFilter } from "@/lib/auth/sichtbarkeit";
import { formatMonat, monatsende, type IsoDatum } from "@/lib/datum";
import { deckungAus, ladeGesellschaftsKonten, letzterMonat, rechneMonatsende } from "@/lib/daten/monatsende";
import { deckungWarnung } from "@/lib/deckung";
import { ladeLiquiditaet } from "@/lib/daten/liquiditaet";
import { ladeRechengrundlage } from "@/lib/daten/portfolio";
import { ladeVormonatJeHaus } from "@/lib/daten/rueckstaende";
import type { Formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { REICHWEITE_HINWEIS_QUARTALE } from "@/lib/gesellschaftskonto";
import { ladeVersicherungen, versicherungsWarnungen } from "./versicherungen";
import { quartalImJahr, quartalJahr } from "@/lib/quartalszahlungen";
import { AMPEL_GRUEN, ampelJeGesellschaft, ermittleWarnungen, statusWerte, type AmpelStand, type Warnung } from "@/lib/warnungen";

export const WARNUNG_ARTEN = ["zinsbindung", "covenant", "sperre", "rueckstand", "leerstand", "liquiditaet", "kreditspiegel", "zinsanpassung", "reichweite", "einzahlung", "versicherung", "versicherungsluecke", "versicherungsauflage", "mietauslauf", "leverage"] as const;

type Grundlage = Awaited<ReturnType<typeof ladeRechengrundlage>>;

/**
 * Warnungen der Übersicht für den angemeldeten Benutzer (nur sichtbare Daten; Rückstände nur mit
 * Hausverwaltungsdetails). Wird von der Übersicht und beim Anlegen von Aufgaben genutzt, damit
 * eine Aufgabe nur aus einer Warnung entsteht, die der Benutzer selbst sieht.
 */
export async function ladeWarnungen(kontext: Kontext, stichtag: IsoDatum, grundlage?: Grundlage) {
  const { haeuser, kredite, referenzwerte, sicht } = grundlage ?? (await ladeRechengrundlage(kontext, { bereich: true }));
  const [gesellschaften, hausNamen, covenants] = await Promise.all([
    kontext.db.gesellschaft.findMany({ where: { id: idFilter(sicht.gesellschaftIds) }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    kontext.db.haus.findMany({ where: { id: { in: haeuser.map((h) => h.id) } }, select: { id: true, bezeichnung: true, gesellschaftId: true } }),
    kontext.db.covenant.findMany({
      where: { kreditId: { in: kredite.map((k) => k.id) } },
      select: { kreditId: true, kennzahl: true, vergleich: true, schwellenwert: true, folge: true },
    }),
  ]);
  const darfGesellschaften = darf(kontext.rechte, "gesellschaften");
  const liquiditaet = darfGesellschaften && (haeuser.length > 0 || kredite.length > 0)
    ? await ladeLiquiditaet(kontext, { haeuser, kredite, referenzwerte }, gesellschaften.map((g) => g.id), stichtag)
    : [];
  // Rückstände gehören zu den Hausverwaltungsdetails und erscheinen ohne den Schalter nicht.
  const details = kontext.rechte.hausverwaltungsdetails;
  const arten = WARNUNG_ARTEN.filter((a) => details || a !== "rueckstand");
  const warnungen = ermittleWarnungen(
    haeuser,
    kredite,
    covenants.map((c) => ({ ...c, schwellenwert: c.schwellenwert ? dezimal(c.schwellenwert) : null })),
    referenzwerte,
    stichtag,
    liquiditaet.map((l) => ({ gesellschaftId: l.id, plan: l.plan })),
  ).filter((w) => details || w.art !== "rueckstand");

  // Deckung Zins & Tilgung (Zeile in der Übersicht): Gesellschaften mit Übertrag bzw. Einzahlung zum nächsten Zahltermin
  const deckung = { uebertrag: 0, einzahlung: 0, zahltermin: null as IsoDatum | null };
  // Reichweite des Gesellschaftskontos: Hinweis, wenn das Guthaben weniger als 4 Quartale reicht (ohne Ampel-Wirkung)
  if (darfGesellschaften && kredite.length > 0) {
    // wie in der Monatsende-Übersicht: Sicht zum letzten abgeschlossenen Monatsende
    const konten = await ladeGesellschaftsKonten(kontext, {}, { haeuser, kredite, referenzwerte, sicht } as Grundlage);
    const monat = letzterMonat(stichtag);
    for (const g of konten.liste) {
      const zeile = rechneMonatsende(g, monat, konten.referenzwerte);
      // Deckung Zins & Tilgung zum nächsten Zahltermin (ohne Ampel-Wirkung)
      const dk = deckungAus(zeile, konten.referenzwerte);
      if (dk.ergebnis.stufe === "uebertrag" || dk.ergebnis.stufe === "einzahlung") {
        deckung[dk.ergebnis.stufe]++;
        const termin = dk.zeitraum.zahltermin === null ? null : monatsende(dk.zeitraum.zahltermin);
        if (termin && (!deckung.zahltermin || termin < deckung.zahltermin)) deckung.zahltermin = termin;
      }
      const d = deckungWarnung(dk, stichtag);
      if (d) warnungen.push({ art: "einzahlung", stufe: d.stufe, gesellschaftId: g.id, zahltermin: d.zahltermin, betrag: d.betrag, deckung: d.art });
      const r = zeile.me.reichweite;
      if (r.art !== "endet" || r.quartaleBisLuecke >= REICHWEITE_HINWEIS_QUARTALE) continue;
      warnungen.push({ art: "reichweite", stufe: r.quartaleBisLuecke < 2 ? "hoch" : "mittel", gesellschaftId: g.id, bis: r.bis, ersteLuecke: r.ersteLuecke, fehlbetrag: r.fehlbetragJeQuartal });
    }
  }

  // Versicherungen (Ansicht „Versicherungen“): Hinweise ohne Ampel-Wirkung
  const darfHaeuserV = darf(kontext.rechte, "haeuser");
  const versicherung = darfHaeuserV ? await ladeVersicherungen(kontext, { bereich: true, stichtag }) : null;
  if (versicherung) warnungen.push(...versicherungsWarnungen(versicherung, darfGesellschaften));

  // Entwicklung zum Vormonat je Haus (Summe laut Mieterliste des Vormonats); ändert keine Warnung, nur den Text.
  const rueckstandWarnungen = warnungen.filter((w) => w.art === "rueckstand");
  if (rueckstandWarnungen.length) {
    const vormonat = await ladeVormonatJeHaus(kontext, rueckstandWarnungen.map((w) => w.hausId), stichtag);
    for (const w of rueckstandWarnungen) w.vormonat = vormonat.get(w.hausId) ?? { summe: null, stichtag: null };
  }

  const hausName = new Map(hausNamen.map((h) => [h.id, h.bezeichnung]));
  const hausGesellschaft = new Map(hausNamen.map((h) => [h.id, h.gesellschaftId]));
  const kreditName = new Map(kredite.map((k) => [k.id, k.bezeichnung]));
  const kreditGesellschaft = new Map(kredite.map((k) => [k.id, k.gesellschaftId]));
  const gesellschaftName = new Map(gesellschaften.map((g) => [g.id, g.name]));
  const darfHaeuser = darf(kontext.rechte, "haeuser");
  const darfMieter = darf(kontext.rechte, "mieter");

  const link = (w: Warnung): { href: string | null; name: string } => {
    if (w.art === "liquiditaet") return { href: `/liquiditaet?g=${w.gesellschaftId}`, name: gesellschaftName.get(w.gesellschaftId) ?? "" };
    if (w.art === "reichweite" || w.art === "einzahlung") return { href: `/monatsende?g=${w.gesellschaftId}#g-${w.gesellschaftId}`, name: gesellschaftName.get(w.gesellschaftId) ?? "" };
    if (w.art === "leverage") return { href: darfGesellschaften ? `/gesellschaften/${w.gesellschaftId}#ertrag` : null, name: gesellschaftName.get(w.gesellschaftId) ?? "" };
    if (w.art === "mietauslauf") return { href: darfHaeuser ? `/haeuser/${w.hausId}#ertrag` : null, name: hausName.get(w.hausId) ?? "" };
    if (w.art === "kreditspiegel") return { href: darfGesellschaften ? `/kreditspiegel?m=${w.monat.slice(0, 7)}#kredit-${w.kreditId}` : null, name: kreditName.get(w.kreditId) ?? "" };
    if (w.art === "zinsanpassung") return { href: darfGesellschaften ? `/zinsanpassungen#kredit-${w.kreditId}` : null, name: kreditName.get(w.kreditId) ?? "" };
    if (w.art === "zinsbindung" || w.art === "covenant" || w.art === "sperre") {
      return { href: darfGesellschaften ? `/gesellschaften/kredite/${w.kreditId}` : null, name: kreditName.get(w.kreditId) ?? "" };
    }
    if (w.art === "versicherung") {
      const p = versicherung?.policen.find((x) => x.id === w.policeId);
      return { href: `/versicherungen/${w.policeId}`, name: p ? `${p.haus?.bezeichnung ?? gesellschaftName.get(p.gesellschaftId) ?? ""} · ${p.versicherer}` : w.versicherer };
    }
    if (w.art === "versicherungsluecke") return { href: `/versicherungen?h=${w.hausId}`, name: hausName.get(w.hausId) ?? "" };
    if (w.art === "versicherungsauflage") return { href: darfGesellschaften ? `/gesellschaften/kredite/${w.kreditId}#versicherungsauflagen` : `/versicherungen?h=${w.hausId}`, name: `${kreditName.get(w.kreditId) ?? ""} · ${hausName.get(w.hausId) ?? ""}` };
    const href = w.art === "rueckstand" && darfMieter ? `/rueckstaende?haus=${w.hausId}` : darfHaeuser ? `/haeuser/${w.hausId}` : null;
    return { href, name: hausName.get(w.hausId) ?? "" };
  };
  /** Zuordnung für Aufgaben (Sichtbarkeit): Gesellschaft und ggf. Haus */
  const zuordnung = (w: Warnung): { gesellschaftId: string | null; hausId: string | null } => {
    if (w.art === "liquiditaet" || w.art === "reichweite" || w.art === "einzahlung" || w.art === "leverage") return { gesellschaftId: w.gesellschaftId, hausId: null };
    if (w.art === "zinsbindung" || w.art === "covenant" || w.art === "sperre" || w.art === "kreditspiegel" || w.art === "zinsanpassung") return { gesellschaftId: kreditGesellschaft.get(w.kreditId) ?? null, hausId: null };
    if (w.art === "versicherung") return { gesellschaftId: w.gesellschaftId, hausId: w.hausId };
    if (w.art === "versicherungsauflage") return { gesellschaftId: kreditGesellschaft.get(w.kreditId) ?? null, hausId: w.hausId };
    return { gesellschaftId: hausGesellschaft.get(w.hausId) ?? null, hausId: w.hausId };
  };
  const covenantDaten = covenants.map((c) => ({ ...c, schwellenwert: c.schwellenwert ? dezimal(c.schwellenwert) : null }));
  return { warnungen, arten, gesellschaften, link, zuordnung, grundlage: { haeuser, kredite, referenzwerte }, covenants: covenantDaten, details, liquiditaet, deckung };
}

/** Ampel je Gesellschaft (Gesellschaftsübersicht) aus denselben Warnungen wie in der Übersicht. */
export async function ladeAmpel(kontext: Kontext, stichtag: IsoDatum, grundlage?: Grundlage): Promise<Map<string, AmpelStand>> {
  const { warnungen, zuordnung, gesellschaften, grundlage: g, covenants, details } = await ladeWarnungen(kontext, stichtag, grundlage);
  const ampel = ampelJeGesellschaft(warnungen.map((warnung) => ({ warnung, gesellschaftId: zuordnung(warnung).gesellschaftId })));
  for (const ges of gesellschaften) {
    const stand = ampel.get(ges.id) ?? { ...AMPEL_GRUEN, gruende: [] };
    stand.werte = statusWerte(ges.id, g.haeuser, g.kredite, covenants, g.referenzwerte, stichtag, details);
    ampel.set(ges.id, stand);
  }
  return ampel;
}

/** Fester Schlüssel einer Warnung, damit je Warnung höchstens eine offene Aufgabe entsteht. */
export function warnungSchluessel(w: Warnung): string {
  switch (w.art) {
    case "zinsbindung":
      return `warnung|zinsbindung|${w.kreditId}|${w.bis}`;
    case "covenant":
    case "sperre":
      return `warnung|${w.art}|${w.kreditId}|${w.kennzahl}`;
    case "rueckstand":
    case "leerstand":
    case "mietauslauf":
      return `warnung|${w.art}|${w.hausId}`;
    case "leverage":
      return `warnung|leverage|${w.gesellschaftId}`;
    case "liquiditaet":
      return `warnung|liquiditaet|${w.gesellschaftId}|${w.monat}`;
    case "kreditspiegel":
      return `warnung|kreditspiegel|${w.kreditId}|${w.monat}`;
    case "zinsanpassung":
      return `warnung|zinsanpassung|${w.kreditId}|${w.datum}`;
    case "reichweite":
      return `warnung|reichweite|${w.gesellschaftId}|${w.ersteLuecke}`;
    case "einzahlung":
      return `warnung|einzahlung|${w.gesellschaftId}|${w.zahltermin}|${w.deckung}`;
    case "versicherung":
      return `warnung|versicherung|${w.policeId}|${w.grund}|${w.datum}`;
    case "versicherungsluecke":
      return `warnung|versicherungsluecke|${w.hausId}`;
    case "versicherungsauflage":
      return `warnung|versicherungsauflage|${w.kreditId}|${w.hausId}|${w.versicherungsart}`;
  }
}

/** Text einer Warnung (wie in der Übersicht). */
export function warnungText(w: Warnung, t: Texte, f: Formatierer, stichtag: IsoDatum): string {
  const tu = t.uebersicht;
  switch (w.art) {
    case "zinsbindung":
      return w.bis < stichtag
        ? fuelle(tu.zinsbindungAbgelaufen, { datum: f.datum(w.bis), restschuld: w.restschuld ? f.betragGanz(w.restschuld) : t.allgemein.unbekannt })
        : fuelle(tu.zinsbindungText, {
            wann: w.monate === 0 ? tu.diesenMonat : w.monate === 1 ? tu.inEinemMonat : fuelle(tu.inMonaten, { monate: w.monate }),
            datum: f.datum(w.bis),
            restschuld: w.restschuld ? f.betragGanz(w.restschuld) : t.allgemein.unbekannt,
          });
    case "covenant":
    case "sperre": {
      const prozent = istProzentKennzahl(w.kennzahl);
      const werte = {
        kennzahl: w.kennzahl,
        wert: prozent ? f.prozent(w.wert, 1) : f.faktor(w.wert),
        vergleich: t.vergleiche[w.vergleich],
        schwelle: prozent ? f.prozent(w.schwellenwert, 1) : f.faktor(w.schwellenwert),
      };
      if (w.art === "sperre") return fuelle(w.stufe === "hoch" ? tu.sperreAktiv : tu.sperreKnapp, werte);
      return fuelle(w.stufe === "hoch" ? tu.covenantVerletzt : tu.covenantKnapp, werte);
    }
    case "rueckstand":
      return (
        fuelle(tu.rueckstandText, { anzahl: w.anzahl, summe: f.betrag(w.summe) }) +
        (w.anzahlHoch > 0 ? fuelle(tu.rueckstandHoch, { anzahl: w.anzahlHoch }) + (w.anzahlHochSoll ? fuelle(tu.rueckstandHochSoll, { anzahl: w.anzahlHochSoll }) : "") : "") +
        (!w.vormonat
          ? ""
          : w.vormonat.summe === null
            ? tu.rueckstandVormonatUnbekannt
            : fuelle(tu.rueckstandVormonat, {
                datum: f.datum(w.vormonat.stichtag),
                summe: f.betrag(w.vormonat.summe),
                veraenderung: `${w.summe.greaterThan(w.vormonat.summe) ? "+" : ""}${f.betrag(w.summe.minus(w.vormonat.summe))}`,
              }))
      );
    case "liquiditaet":
      return w.stufe === "hoch"
        ? fuelle(tu.liquiditaetEngpass, { monat: formatMonat(w.monat), bestand: f.betragGanz(w.bestand) })
        : fuelle(tu.liquiditaetMindest, { monat: formatMonat(w.monat), bestand: f.betragGanz(w.bestand), mindest: f.betragGanz(w.mindest) });
    case "kreditspiegel": {
      const teile = w.markierungen.filter((m) => m === "abweichung" || m === "buchungFehlt" || m === "sondertilgung").map((m) =>
        m === "abweichung" && w.abweichung
          ? fuelle(tu.kreditspiegelAbweichung, { betrag: f.betrag(w.abweichung) })
          : m === "buchungFehlt"
            ? fuelle(tu.kreditspiegelFehlt, { arten: w.fehlt.map((a) => t.buchungsArten[a]).join(" und ") })
            : t.kreditspiegel.markierungen[m],
      );
      return fuelle(tu.kreditspiegelText, { monat: formatMonat(w.monat), teile: teile.join(", ") });
    }
    case "reichweite": {
      const q = (n: number) => fuelle(t.monatsende.quartalName, { q: quartalImJahr(n), jahr: quartalJahr(n) });
      if (!w.fehlbetrag) return fuelle(tu.reichweiteMindest, { bis: q(w.bis ?? w.ersteLuecke - 1) });
      return w.bis === null
        ? fuelle(tu.reichweiteSofort, { quartal: q(w.ersteLuecke), fehlbetrag: f.betragGanz(w.fehlbetrag) })
        : fuelle(tu.reichweiteText, { bis: q(w.bis), fehlbetrag: f.betragGanz(w.fehlbetrag) });
    }
    case "einzahlung":
      return fuelle(w.deckung === "einzahlung" ? tu.einzahlungText : tu.deckungUebertragText, { betrag: f.betragGanz(w.betrag), datum: f.datum(w.zahltermin) });
    case "zinsanpassung":
      return fuelle(tu.zinsanpassungText, {
        datum: f.datum(w.datum),
        neu: w.satzNeu ? f.prozent(w.satzNeu, 3) : t.allgemein.unbekannt,
        alt: w.satzAktuell ? f.prozent(w.satzAktuell, 3) : t.allgemein.unbekannt,
        zinsJahr: w.veraenderungZinsJahr ? `${w.veraenderungZinsJahr.greaterThan(0) ? "+" : ""}${f.betragGanz(w.veraenderungZinsJahr)}` : t.allgemein.unbekannt,
      });
    case "versicherung":
      return fuelle(t.versicherungen.warnung[w.grund], { art: t.versicherungen.arten[w.versicherungsart], versicherer: w.versicherer, datum: f.datum(w.datum) });
    case "versicherungsluecke":
      return [
        w.fehlt.length ? fuelle(t.versicherungen.warnung.luecke, { arten: w.fehlt.map((a) => t.versicherungen.arten[a]).join(", ") }) : null,
        w.unklar.length ? fuelle(t.versicherungen.warnung.unklar, { arten: w.unklar.map((a) => t.versicherungen.arten[a]).join(", ") }) : null,
      ]
        .filter(Boolean)
        .join(" ");
    case "versicherungsauflage":
      return fuelle(t.versicherungen.warnung.auflage, { art: t.versicherungen.arten[w.versicherungsart], maengel: w.mangel.map((m) => t.versicherungen.maengel[m]).join(", ") });
    case "mietauslauf":
      return fuelle(t.ertrag.warnungMietauslauf, { anteil: f.prozent(w.anteil, 1), betrag: f.betragGanz(w.betrag) });
    case "leverage":
      return fuelle(t.ertrag.warnungLeverage, { spread: fuelle(t.kennzahlen.prozentpunkte, { wert: f.zahl(w.spread, 2) }), rendite: f.prozent(w.rendite, 2), zins: f.prozent(w.zins, 2) });
    case "leerstand":
      return fuelle(tu.leerstandText, {
        quote: f.prozent(w.quote, 1),
        einheiten: w.leereEinheiten,
        gesamt: w.einheiten,
        monat: f.betrag(w.erwartetMonat),
        jahr: f.jahresmiete(w.erwartetMonat),
      });
  }
}
