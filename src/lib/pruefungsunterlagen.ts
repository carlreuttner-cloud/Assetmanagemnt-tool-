/**
 * Prüfungsunterlagen für den Wirtschaftsprüfer je Gesellschaft und Geschäftsjahr (Teil 1, Phase 74):
 * Darlehensspiegel mit Abstimmung zu Bankbuchungen und Saldenbestätigungen, Mieten- und
 * Forderungsübersicht (Soll, Ist, Rückstände, Kautionen), Anlagen- und Investitionsübersicht,
 * Kapitalkonten, Zinssicherungen, Abstimmungsliste, Belegverzeichnis und fehlende Belege.
 *
 * Reine Funktion; Zahlen verweisen über die Belegnummer (B-001 …) auf das Dokument in der Ablage
 * oder nennen die Quelle. Nichts wird geschätzt: fehlt ein Beleg, steht „unbekannt“ bzw. „offen“.
 */
import { fuelle, type Texte } from "@/i18n";
import { sammleLuecken, zellen, type Abschnitt, type BerichtInhalt, type Zelle } from "./bericht";
import { monatsNummer, monatsanfang, monatsende, plusTage, type IsoDatum } from "./datum";
import type { Formatierer } from "./format";
import { dezimal, type Decimal } from "./geld";
import { kontosummen, type Bewegung } from "./kapitalkonto";
import { restschuldNachweis, sortiereBuchungen, type KreditDaten } from "./kredit";
import { aktuelleKontostaende } from "./liquiditaet";

export interface PruefDokument {
  id: string;
  titel: string;
  dateiname: string;
  kategorie: string | null;
  datum: IsoDatum | null;
  jahr: number | null;
  kreditId: string | null;
  hausId: string | null;
  gesellschaftId: string | null;
  bezug: string;
}

export interface PruefungsEingabe {
  gesellschaft: { id: string; name: string };
  mandant: string;
  jahr: number;
  beginn: IsoDatum;
  ende: IsoDatum;
  /** Geschäftsjahr laut erfasstem Abschluss oder Kalenderjahr */
  zeitraumQuelle: "abschluss" | "kalenderjahr";
  erstelltAm: Date;
  erstelltVon: string;
  kredite: Array<{ daten: KreditDaten; name: string; bank: string | null; kreditnummer: string | null }>;
  haeuser: Array<{ id: string; name: string; kaufdatum: IsoDatum | null; kaufpreis: Decimal | null }>;
  einheiten: Array<{
    hausId: string;
    bezeichnung: string;
    vertraege: Array<{ mieter: string; beginn: IsoDatum; ende: IsoDatum | null; istMiete: Decimal; sollMiete: Decimal; rueckstand: Decimal; rueckstandStichtag: IsoDatum | null; kaution: Decimal | null; letzteMieterhoehung: IsoDatum | null }>;
  }>;
  investitionen: Array<{ hausId: string; datum: IsoDatum; betrag: Decimal; kategorie: string | null; beschreibung: string }>;
  gesellschafter: Array<{ name: string; beteiligungProzent: Decimal | null; bewegungen: Array<Bewegung & { quelle: string | null }> }>;
  konten: Array<{ id: string; konto: string; stichtag: IsoDatum; betrag: Decimal; quelle: string | null }>;
  abschluss: { verbindlichkeitenBanken: Decimal | null; liquideMittel: Decimal | null; status: "ENDGUELTIG" | "ENTWURF"; quelle: string } | null;
  dokumente: PruefDokument[];
  /** fehlende Pflichtdokumente laut Dokumentencheckliste */
  pflichtFehlt: Array<{ vorgabe: string; bezug: string }>;
}

const TOLERANZ = dezimal(1);

/** Monate des Zeitraums, in denen das Mietverhältnis mindestens einen Tag läuft. */
export function monateImZeitraum(v: { beginn: IsoDatum; ende: IsoDatum | null }, beginn: IsoDatum, ende: IsoDatum): number {
  let n = 0;
  for (let m = monatsNummer(beginn); m <= monatsNummer(ende); m++) {
    const von = monatsanfang(m) < beginn ? beginn : monatsanfang(m);
    const bis = monatsende(m) > ende ? ende : monatsende(m);
    if (v.beginn <= bis && (v.ende === null || v.ende >= von)) n++;
  }
  return n;
}

export interface DarlehensZeile {
  anfang: { betrag: Decimal; stichtag: IsoDatum; quelle: string | null } | null;
  auszahlungen: Decimal;
  tilgung: Decimal;
  sondertilgung: Decimal;
  zinsen: Decimal;
  gebuehren: Decimal;
  buchungen: number;
  rechnerischesEnde: Decimal | null;
  belegtesEnde: { betrag: Decimal; stichtag: IsoDatum; quelle: string | null; quelleText: string | null; herkunft: string } | null;
  /** belegtes Ende − rechnerisches Ende; nur bei Beleg genau zum Geschäftsjahresende */
  differenz: Decimal | null;
  status: "abgestimmt" | "differenz" | "offen";
}

/**
 * Darlehensspiegel eines Kredits: Anfangsbestand aus dem letzten Beleg bis Vorjahresende,
 * Bewegungen laut Bankbuchungen seit diesem Beleg, rechnerischer Endbestand und Abgleich mit dem
 * Beleg zum Geschäftsjahresende (Saldenbestätigung, Kontoauszug, Jahresabschluss).
 */
export function darlehensspiegel(k: KreditDaten, beginn: IsoDatum, ende: IsoDatum): DarlehensZeile {
  const vortag = plusTage(beginn, -1);
  const start = restschuldNachweis(k, vortag);
  const ab = start?.herkunft === "nichtAusgezahlt" ? vortag : (start?.stichtag ?? null);
  const imZeitraum = sortiereBuchungen(k.buchungen.filter((b) => b.datum >= beginn && b.datum <= ende));
  const fortschreibung = ab === null ? [] : k.buchungen.filter((b) => b.datum > ab && b.datum <= ende);
  const summe = (liste: typeof k.buchungen, art: string) => liste.filter((b) => b.art === art).reduce((s, b) => s.plus(b.betrag), dezimal(0));
  const rechnerischesEnde = start ? start.betrag.plus(summe(fortschreibung, "AUSZAHLUNG")).minus(summe(fortschreibung, "TILGUNG")).minus(summe(fortschreibung, "SONDERTILGUNG")) : null;
  const endBeleg = restschuldNachweis(k, ende);
  const zumEnde = endBeleg && endBeleg.stichtag === ende && endBeleg.herkunft !== "nichtAusgezahlt" ? endBeleg : null;
  const differenz = zumEnde && rechnerischesEnde ? zumEnde.betrag.minus(rechnerischesEnde) : null;
  return {
    anfang: start ? { betrag: start.betrag, stichtag: start.stichtag, quelle: start.quelle } : null,
    auszahlungen: summe(imZeitraum, "AUSZAHLUNG"),
    tilgung: summe(imZeitraum, "TILGUNG"),
    sondertilgung: summe(imZeitraum, "SONDERTILGUNG"),
    zinsen: summe(imZeitraum, "ZINS"),
    gebuehren: summe(imZeitraum, "GEBUEHR"),
    buchungen: imZeitraum.length,
    rechnerischesEnde,
    belegtesEnde: endBeleg ? { betrag: endBeleg.betrag, stichtag: endBeleg.stichtag, quelle: endBeleg.quelle, quelleText: endBeleg.quelleText, herkunft: endBeleg.herkunft } : null,
    differenz,
    status: differenz === null ? "offen" : differenz.abs().lessThan(TOLERANZ) ? "abgestimmt" : "differenz",
  };
}

export function erstellePruefungsunterlagen(e: PruefungsEingabe, t: Texte, f: Formatierer): BerichtInhalt {
  const tp = t.pruefungsunterlagen;
  const tb = t.bankbericht;
  const z = zellen(f, tb.unbekannt);
  const { beginn, ende, jahr } = e;
  const hausName = new Map(e.haeuser.map((h) => [h.id, h.name]));
  const abschnitte: Abschnitt[] = [];
  const quellen = new Set<string>([tp.quellen.buchungen, tp.quellen.mietvertraege]);
  const fehlend: Zelle[][] = [];
  const offen = (text: string, bezug: string) => fehlend.push([z.text(bezug), z.text(text, { ton: "schlecht" })]);

  // Belegverzeichnis: Dokumente des Geschäftsjahres (Dokumentdatum im Zeitraum, sonst Jahr)
  const belege = e.dokumente
    .filter((d) => (d.datum ? d.datum >= beginn && d.datum <= ende : d.jahr === jahr))
    .sort((a, b) => (a.datum ?? "").localeCompare(b.datum ?? "") || a.titel.localeCompare(b.titel, "de"))
    .map((d, i) => ({ ...d, nummer: `B-${String(i + 1).padStart(3, "0")}` }));
  const belegZu = (pruef: (d: PruefDokument) => boolean) => belege.find(pruef) ?? null;
  const verweis = (b: { nummer: string } | null, quelle: string | null) => [b ? b.nummer : null, quelle].filter(Boolean).join(" · ") || null;

  // 1. Darlehensspiegel
  const spiegel = e.kredite.map((k) => ({ k, d: darlehensspiegel(k.daten, beginn, ende) }));
  const abstimmung: Zelle[][] = [];
  const zeilen: Zelle[][] = spiegel.map(({ k, d }) => {
    const anfangBeleg = d.anfang && d.anfang.quelle ? belegZu((x) => x.kreditId === k.daten.id && x.datum === d.anfang!.stichtag) : null;
    const endBeleg = d.belegtesEnde ? belegZu((x) => x.kreditId === k.daten.id && x.datum === d.belegtesEnde!.stichtag) : null;
    const anfangQuelle = d.anfang?.quelle ? t.saldoQuellen[d.anfang.quelle as keyof typeof t.saldoQuellen] : null;
    const endQuelle = d.belegtesEnde ? [d.belegtesEnde.quelle ? t.saldoQuellen[d.belegtesEnde.quelle as keyof typeof t.saldoQuellen] : null, d.belegtesEnde.quelleText].filter(Boolean).join(": ") : null;
    if (d.belegtesEnde && endQuelle) quellen.add(`${tp.quellen.saldo} ${k.name} ${f.datum(d.belegtesEnde.stichtag)}: ${endQuelle}`);
    if (!d.anfang) offen(fuelle(tp.fehlt.anfang, { datum: f.datum(plusTage(beginn, -1)) }), k.name);
    if (!d.belegtesEnde || d.belegtesEnde.stichtag !== ende) offen(fuelle(tp.fehlt.saldoEnde, { datum: f.datum(ende) }), k.name);
    else if (!endBeleg) offen(fuelle(tp.fehlt.saldoDokument, { datum: f.datum(ende) }), k.name);
    abstimmung.push([
      z.text(fuelle(tp.abstimmung.kredit, { name: k.name })),
      z.betrag(d.rechnerischesEnde, { fehlt: tp.fehlt.anfangKurz }),
      z.betrag(d.belegtesEnde?.stichtag === ende ? d.belegtesEnde.betrag : null, { fehlt: tp.fehlt.saldoEndeKurz }),
      z.betrag(d.differenz, { fehlt: tp.status.offen, ton: d.status === "differenz" ? "schlecht" : undefined }),
      z.text(tp.status[d.status], { fett: true, ton: d.status === "abgestimmt" ? "gut" : d.status === "differenz" ? "schlecht" : "warnung", pruefen: d.status === "differenz" ? tp.pruefen.differenz : undefined }),
      z.text(verweis(endBeleg, endQuelle)),
    ]);
    return [
      z.text(k.name, { fett: true }),
      z.text([k.bank, k.kreditnummer].filter(Boolean).join(" · ") || null),
      z.betrag(d.anfang?.betrag, { fehlt: tp.fehlt.anfangKurz, stichtag: d.anfang?.stichtag, pruefen: d.anfang && d.anfang.stichtag < plusTage(beginn, -1) ? fuelle(tb.pruefen.alterSaldo, { datum: f.datum(d.anfang.stichtag) }) : undefined }),
      z.text(d.anfang ? `${f.datum(d.anfang.stichtag)}${verweis(anfangBeleg, anfangQuelle) ? ` · ${verweis(anfangBeleg, anfangQuelle)}` : ""}` : null),
      z.betrag(d.auszahlungen),
      z.betrag(d.tilgung),
      z.betrag(d.sondertilgung),
      z.betrag(d.rechnerischesEnde, { fehlt: tp.fehlt.anfangKurz, hinweis: tp.formeln.rechnerisch }),
      z.betrag(d.belegtesEnde?.stichtag === ende ? d.belegtesEnde.betrag : null, { fehlt: fuelle(tp.fehlt.saldoEnde, { datum: f.datum(ende) }) }),
      z.text(verweis(endBeleg, endQuelle)),
      z.betrag(d.differenz, { fehlt: tp.status.offen, ton: d.status === "differenz" ? "schlecht" : d.status === "abgestimmt" ? "gut" : undefined }),
      z.betrag(d.zinsen),
      z.betrag(d.gebuehren),
      z.zahl(d.buchungen),
    ];
  });
  const summe = (w: (d: DarlehensZeile) => Decimal | null) => {
    const werte = spiegel.map((s) => w(s.d));
    return werte.some((x) => x === null) ? null : werte.reduce((s: Decimal, x) => s.plus(x!), dezimal(0));
  };
  const guthaben = e.kredite.flatMap((k) => (k.daten.salden ?? []).filter((s) => s.art === "GUTHABEN" && s.stichtag && s.stichtag >= beginn && s.stichtag <= ende).map((s) => ({ k, s })));
  const entwuerfe = e.kredite.flatMap((k) => (k.daten.salden ?? []).filter((s) => s.status === "ENTWURF" || !s.stichtag).map((s) => ({ k, s })));
  abschnitte.push({
    id: "darlehensspiegel",
    titel: tp.abschnitte.darlehensspiegel,
    bloecke: [
      { art: "text", text: tp.darlehensHinweis, ton: "hinweis" },
      {
        art: "tabelle",
        spalten: [
          { titel: tb.spalten.kredit },
          { titel: tb.spalten.bank },
          { titel: fuelle(tp.spalten.anfang, { datum: f.datum(plusTage(beginn, -1)) }), typ: "betrag" },
          { titel: tp.spalten.anfangBeleg },
          { titel: tp.spalten.auszahlungen, typ: "betrag" },
          { titel: tp.spalten.tilgung, typ: "betrag" },
          { titel: tp.spalten.sondertilgung, typ: "betrag" },
          { titel: tp.spalten.rechnerisch, typ: "betrag" },
          { titel: fuelle(tp.spalten.belegt, { datum: f.datum(ende) }), typ: "betrag" },
          { titel: tp.spalten.beleg },
          { titel: tp.spalten.differenz, typ: "betrag" },
          { titel: tp.spalten.zinsen, typ: "betrag" },
          { titel: tp.spalten.gebuehren, typ: "betrag" },
          { titel: tp.spalten.buchungen, typ: "zahl" },
        ],
        zeilen,
        summe: [
          z.text(tb.summe, { fett: true }),
          z.text(""),
          z.betrag(summe((d) => d.anfang?.betrag ?? null), { fett: true, fehlt: tp.fehlt.teilsumme }),
          z.text(""),
          z.betrag(summe((d) => d.auszahlungen), { fett: true }),
          z.betrag(summe((d) => d.tilgung), { fett: true }),
          z.betrag(summe((d) => d.sondertilgung), { fett: true }),
          z.betrag(summe((d) => d.rechnerischesEnde), { fett: true, fehlt: tp.fehlt.teilsumme }),
          z.betrag(summe((d) => (d.belegtesEnde?.stichtag === ende ? d.belegtesEnde.betrag : null)), { fett: true, fehlt: tp.fehlt.teilsumme }),
          z.text(""),
          z.text(""),
          z.betrag(summe((d) => d.zinsen), { fett: true }),
          z.betrag(summe((d) => d.gebuehren), { fett: true }),
          z.text(""),
        ],
      },
      ...(guthaben.length > 0
        ? [
            {
              art: "tabelle" as const,
              titel: tp.guthaben,
              spalten: [{ titel: tb.spalten.kredit }, { titel: tb.spalten.stichtag, typ: "datum" as const }, { titel: tb.spalten.betrag, typ: "betrag" as const }, { titel: tb.spalten.quelle }],
              zeilen: guthaben.map(({ k, s }) => [z.text(k.name), z.datum(s.stichtag), z.betrag(s.betrag), z.text([t.saldoQuellen[s.quelle], s.quelleText].filter(Boolean).join(": "))]),
            },
          ]
        : []),
      ...(entwuerfe.length > 0
        ? [
            {
              art: "tabelle" as const,
              titel: tp.nichtVerwendet,
              spalten: [{ titel: tb.spalten.kredit }, { titel: tb.spalten.stichtag }, { titel: tb.spalten.betrag, typ: "betrag" as const }, { titel: tb.spalten.status }, { titel: tb.spalten.quelle }],
              zeilen: entwuerfe.map(({ k, s }) => [
                z.text(k.name),
                z.text(s.stichtag ? f.datum(s.stichtag) : (s.stichtagHinweis ?? tp.stichtagUnklar)),
                z.betrag(s.betrag),
                z.text(s.status === "ENTWURF" ? tp.entwurf : tp.stichtagUnklar, { ton: "warnung" }),
                z.text([t.saldoQuellen[s.quelle], s.quelleText].filter(Boolean).join(": ")),
              ]),
            },
          ]
        : []),
    ],
  });

  // 2. Mieten und Forderungen
  const mietZeilen: Zelle[][] = [];
  let sollSumme = dezimal(0);
  let istSumme = dezimal(0);
  let rueckSumme = dezimal(0);
  let kautionSumme = dezimal(0);
  let kautionFehlt = 0;
  for (const x of e.einheiten) {
    for (const v of x.vertraege) {
      const monate = monateImZeitraum(v, beginn, ende);
      if (monate === 0) continue;
      const soll = v.sollMiete.times(monate);
      const ist = v.istMiete.times(monate);
      sollSumme = sollSumme.plus(soll);
      istSumme = istSumme.plus(ist);
      rueckSumme = rueckSumme.plus(v.rueckstand);
      if (v.kaution) kautionSumme = kautionSumme.plus(v.kaution);
      else kautionFehlt++;
      const aenderung = v.letzteMieterhoehung && v.letzteMieterhoehung >= beginn && v.letzteMieterhoehung <= ende ? fuelle(tp.pruefen.mietaenderung, { datum: f.datum(v.letzteMieterhoehung) }) : undefined;
      mietZeilen.push([
        z.text(`${hausName.get(x.hausId) ?? ""} · ${x.bezeichnung}`),
        z.text(v.mieter),
        z.text(`${f.datum(v.beginn)} – ${v.ende ? f.datum(v.ende) : tb.unbefristet}`),
        z.zahl(monate),
        z.betrag(soll, { pruefen: aenderung }),
        z.betrag(ist, { ton: ist.lessThan(soll) ? "warnung" : undefined }),
        z.betrag(ist.minus(soll)),
        z.betrag(v.rueckstand, { ton: v.rueckstand.greaterThan(0) ? "schlecht" : undefined, pruefen: v.rueckstand.greaterThan(0) && !v.rueckstandStichtag ? tp.pruefen.rueckstandOhneStand : undefined }),
        v.rueckstandStichtag ? z.datum(v.rueckstandStichtag) : z.text("–"),
        z.betrag(v.kaution, { fehlt: tp.fehlt.kaution }),
      ]);
    }
  }
  if (kautionFehlt > 0) offen(fuelle(tp.fehlt.kautionen, { anzahl: kautionFehlt }), e.gesellschaft.name);
  abschnitte.push({
    id: "mieten",
    titel: tp.abschnitte.mieten,
    bloecke: [
      { art: "text", text: tp.mietenHinweis, ton: "hinweis" },
      {
        art: "angaben",
        zeilen: [
          { label: tp.angaben.soll, wert: z.betrag(sollSumme, { hinweis: tp.formeln.soll }) },
          { label: tp.angaben.ist, wert: z.betrag(istSumme, { hinweis: tp.formeln.ist }) },
          { label: tp.angaben.rueckstaende, wert: z.betrag(rueckSumme, { hinweis: tp.formeln.rueckstand }) },
          { label: tp.angaben.kautionen, wert: kautionFehlt > 0 && kautionSumme.isZero() ? z.unbekannt("betrag", { hinweis: fuelle(tp.fehlt.kautionen, { anzahl: kautionFehlt }) }) : z.betrag(kautionSumme, { pruefen: kautionFehlt > 0 ? fuelle(tp.fehlt.kautionen, { anzahl: kautionFehlt }) : undefined }) },
        ],
      },
      {
        art: "tabelle",
        spalten: [
          { titel: tp.spalten.einheit },
          { titel: tb.spalten.mieter },
          { titel: tp.spalten.vertrag },
          { titel: tp.spalten.monate, typ: "zahl" },
          { titel: tp.spalten.soll, typ: "betrag" },
          { titel: tp.spalten.ist, typ: "betrag" },
          { titel: tp.spalten.abweichung, typ: "betrag" },
          { titel: tp.spalten.rueckstand, typ: "betrag" },
          { titel: tp.spalten.rueckstandStand, typ: "datum" },
          { titel: tp.spalten.kaution, typ: "betrag" },
        ],
        zeilen: mietZeilen,
        summe: [z.text(tb.summe, { fett: true }), z.text(""), z.text(""), z.text(""), z.betrag(sollSumme, { fett: true }), z.betrag(istSumme, { fett: true }), z.betrag(istSumme.minus(sollSumme), { fett: true }), z.betrag(rueckSumme, { fett: true }), z.text(""), z.text("")],
      },
    ],
  });

  // 3. Anlagen und Investitionen
  const invGJ = e.investitionen.filter((i) => i.datum >= beginn && i.datum <= ende).sort((a, b) => a.datum.localeCompare(b.datum));
  abschnitte.push({
    id: "anlagen",
    titel: tp.abschnitte.anlagen,
    bloecke: [
      { art: "text", text: tp.anlagenHinweis, ton: "hinweis" },
      {
        art: "tabelle",
        spalten: [
          { titel: tb.spalten.haus },
          { titel: tb.spalten.kaufdatum, typ: "datum" },
          { titel: tp.spalten.kaufpreis, typ: "betrag" },
          { titel: tp.spalten.invVorjahre, typ: "betrag" },
          { titel: fuelle(tp.spalten.invJahr, { jahr }), typ: "betrag" },
          { titel: tp.spalten.kumuliert, typ: "betrag" },
        ],
        zeilen: e.haeuser.map((h) => {
          const eigen = e.investitionen.filter((i) => i.hausId === h.id);
          const vor = eigen.filter((i) => i.datum < beginn).reduce((s, i) => s.plus(i.betrag), dezimal(0));
          const im = eigen.filter((i) => i.datum >= beginn && i.datum <= ende).reduce((s, i) => s.plus(i.betrag), dezimal(0));
          if (h.kaufpreis === null) offen(tp.fehlt.kaufpreis, h.name);
          return [
            z.text(h.name),
            z.datum(h.kaufdatum, { fehlt: tb.fehlt.kaufdatum }),
            z.betrag(h.kaufpreis, { fehlt: tb.fehlt.kaufpreis }),
            z.betrag(vor),
            z.betrag(im),
            z.betrag(h.kaufpreis ? h.kaufpreis.plus(vor).plus(im) : null, { fehlt: tb.fehlt.kaufpreis, hinweis: tp.formeln.kumuliert }),
          ];
        }),
      },
      invGJ.length === 0
        ? { art: "text", text: fuelle(tp.keineInvestitionen, { jahr }) }
        : {
            art: "tabelle",
            titel: fuelle(tp.investitionenJahr, { jahr }),
            spalten: [{ titel: tb.spalten.stichtag, typ: "datum" }, { titel: tb.spalten.haus }, { titel: tp.spalten.beschreibung }, { titel: tp.spalten.kategorie }, { titel: tb.spalten.betrag, typ: "betrag" }, { titel: tp.spalten.beleg }],
            zeilen: invGJ.map((i) => {
              const beleg = belegZu((d) => d.hausId === i.hausId && d.datum === i.datum);
              if (!beleg) offen(fuelle(tp.fehlt.investition, { datum: f.datum(i.datum), betrag: f.betrag(i.betrag) }), hausName.get(i.hausId) ?? "");
              return [z.datum(i.datum), z.text(hausName.get(i.hausId)), z.text(i.beschreibung), z.text(i.kategorie), z.betrag(i.betrag), z.text(beleg?.nummer ?? null, beleg ? {} : { ton: "warnung", pruefen: tp.pruefen.ohneBeleg })];
            }),
          },
    ],
  });

  // 4. Kapitalkonten
  const vortag = plusTage(beginn, -1);
  abschnitte.push({
    id: "kapitalkonten",
    titel: tp.abschnitte.kapitalkonten,
    bloecke:
      e.gesellschafter.length === 0
        ? [{ art: "text", text: tp.keineGesellschafter, ton: "warnung" }]
        : [
            { art: "text", text: t.glossar.Kapitalsaldo.lang, ton: "hinweis" },
            {
              art: "tabelle",
              spalten: [
                { titel: tp.spalten.gesellschafter },
                { titel: tp.spalten.beteiligung, typ: "prozent" },
                { titel: fuelle(tp.spalten.saldoAnfang, { datum: f.datum(vortag) }), typ: "betrag" },
                { titel: tp.spalten.einlagen, typ: "betrag" },
                { titel: tp.spalten.rueckzahlungen, typ: "betrag" },
                { titel: tp.spalten.ausschuettungen, typ: "betrag" },
                { titel: fuelle(tp.spalten.saldoEnde, { datum: f.datum(ende) }), typ: "betrag" },
                { titel: tp.spalten.ohneDatum, typ: "zahl" },
                { titel: tb.spalten.quelle },
              ],
              zeilen: e.gesellschafter.map((g) => {
                const imJahr = g.bewegungen.filter((b) => b.datum !== null && b.datum >= beginn && b.datum <= ende);
                const s = kontosummen(imJahr);
                const ohne = g.bewegungen.filter((b) => b.datum === null).length;
                for (const b of imJahr) if (b.quelle) quellen.add(`${tp.quellen.kapital} ${g.name}: ${b.quelle}`);
                return [
                  z.text(g.name),
                  z.prozent(g.beteiligungProzent, 2, { fehlt: tp.fehlt.beteiligung }),
                  z.betrag(kontosummen(g.bewegungen, vortag).saldo),
                  z.betrag(s.einlagen),
                  z.betrag(s.rueckzahlungen),
                  z.betrag(s.ausschuettungen),
                  z.betrag(kontosummen(g.bewegungen, ende).saldo),
                  z.zahl(ohne, ohne > 0 ? { pruefen: tp.pruefen.ohneDatum, ton: "warnung" } : {}),
                  z.text([...new Set(imJahr.map((b) => b.quelle).filter(Boolean))].join(", ") || null),
                ];
              }),
            },
          ],
  });

  // 5. Zinssicherungen
  const sicherungen = e.kredite.flatMap((k) => (k.daten.sicherungen ?? []).filter((s) => s.beginn <= ende && s.ende >= beginn).map((s) => ({ k, s })));
  abschnitte.push({
    id: "zinssicherungen",
    titel: tp.abschnitte.zinssicherungen,
    bloecke:
      sicherungen.length === 0
        ? [{ art: "text", text: fuelle(tp.keineSicherungen, { jahr }) }]
        : [
            {
              art: "tabelle",
              spalten: [{ titel: tb.spalten.kredit }, { titel: tb.spalten.art }, { titel: tb.spalten.satz, typ: "prozent" }, { titel: tb.spalten.nominal, typ: "betrag" }, { titel: tb.spalten.beginn, typ: "datum" }, { titel: tb.spalten.ende, typ: "datum" }, { titel: tb.spalten.bank }, { titel: tb.spalten.quelle }],
              zeilen: sicherungen.map(({ k, s }) => [z.text(k.name), z.text(s.art), z.prozent(s.satz, 3), s.nominal ? z.betrag(s.nominal) : z.text(tb.gesamteRestschuld), z.datum(s.beginn), z.datum(s.ende), z.text(s.bank), z.text(s.quelle)]),
            },
          ],
  });

  // 6. Abstimmungsliste: Kredite, Bankverbindlichkeiten und liquide Mittel laut Jahresabschluss
  const bankKredite = spiegel.filter((s) => s.k.daten.kreditart === "BANK" || !s.k.daten.kreditart);
  const bankEnde = bankKredite.every((s) => s.d.belegtesEnde?.stichtag === ende) ? bankKredite.reduce((s, x) => s.plus(x.d.belegtesEnde!.betrag), dezimal(0)) : null;
  const konten = aktuelleKontostaende(e.konten, ende);
  const kontenZumEnde = konten.filter((k) => k.stichtag === ende);
  const liquide = konten.length > 0 && kontenZumEnde.length === konten.length ? konten.reduce((s, k) => s.plus(k.betrag), dezimal(0)) : null;
  if (konten.length === 0) offen(fuelle(tp.fehlt.konten, { datum: f.datum(ende) }), e.gesellschaft.name);
  for (const k of konten.filter((k) => k.stichtag !== ende)) offen(fuelle(tp.fehlt.kontoEnde, { konto: k.konto, datum: f.datum(ende), stand: f.datum(k.stichtag) }), e.gesellschaft.name);
  if (!e.abschluss) offen(fuelle(tp.fehlt.abschluss, { jahr }), e.gesellschaft.name);
  const vergleich = (label: string, eigen: Decimal | null, laut: Decimal | null, quelle: string | null, fehltEigen: string, fehltLaut: string): Zelle[] => {
    const diff = eigen && laut ? laut.minus(eigen) : null;
    const status = diff === null ? "offen" : diff.abs().lessThan(TOLERANZ) ? "abgestimmt" : "differenz";
    return [
      z.text(label),
      z.betrag(eigen, { fehlt: fehltEigen }),
      z.betrag(laut, { fehlt: fehltLaut }),
      z.betrag(diff, { fehlt: tp.status.offen, ton: status === "differenz" ? "schlecht" : undefined }),
      z.text(tp.status[status], { fett: true, ton: status === "abgestimmt" ? "gut" : status === "differenz" ? "schlecht" : "warnung", pruefen: status === "differenz" ? tp.pruefen.differenz : undefined }),
      z.text(quelle),
    ];
  };
  const abschlussQuelle = e.abschluss ? `${e.abschluss.quelle}${e.abschluss.status === "ENTWURF" ? ` (${tp.entwurf})` : ""}` : null;
  abstimmung.push(vergleich(tp.abstimmung.banken, bankEnde, e.abschluss?.verbindlichkeitenBanken ?? null, abschlussQuelle, tp.fehlt.saldoEndeKurz, e.abschluss ? tp.fehlt.posten : fuelle(tp.fehlt.abschluss, { jahr })));
  abstimmung.push(vergleich(tp.abstimmung.liquide, liquide, e.abschluss?.liquideMittel ?? null, abschlussQuelle, fuelle(tp.fehlt.konten, { datum: f.datum(ende) }), e.abschluss ? tp.fehlt.posten : fuelle(tp.fehlt.abschluss, { jahr })));
  abschnitte.push({
    id: "abstimmung",
    titel: tp.abschnitte.abstimmung,
    bloecke: [
      { art: "text", text: tp.abstimmungHinweis, ton: "hinweis" },
      {
        art: "tabelle",
        spalten: [{ titel: tp.spalten.pruefpunkt }, { titel: tp.spalten.laufDaten, typ: "betrag" }, { titel: tp.spalten.lautBeleg, typ: "betrag" }, { titel: tp.spalten.differenz, typ: "betrag" }, { titel: tb.spalten.status }, { titel: tp.spalten.beleg }],
        zeilen: abstimmung,
      },
    ],
  });

  // 7. Belegverzeichnis
  abschnitte.push({
    id: "belege",
    titel: tp.abschnitte.belege,
    bloecke:
      belege.length === 0
        ? [{ art: "text", text: fuelle(tp.keineBelege, { jahr }), ton: "warnung" }]
        : [
            { art: "text", text: tp.belegeHinweis, ton: "hinweis" },
            {
              art: "tabelle",
              spalten: [{ titel: tp.spalten.nummer }, { titel: tb.spalten.stichtag, typ: "datum" }, { titel: tp.spalten.titel }, { titel: tp.spalten.kategorie }, { titel: tp.spalten.bezug }],
              zeilen: belege.map((b) => [z.text(b.nummer, { fett: true }), b.datum ? z.datum(b.datum) : z.text(String(b.jahr ?? "–")), z.text(b.titel), z.text(b.kategorie), z.text(b.bezug)]),
            },
          ],
  });

  // 8. Fehlende Belege
  for (const p of e.pflichtFehlt) offen(fuelle(tp.fehlt.pflicht, { vorgabe: p.vorgabe }), p.bezug);
  abschnitte.push({
    id: "fehlendeBelege",
    titel: tp.abschnitte.fehlendeBelege,
    bloecke:
      fehlend.length === 0
        ? [{ art: "text", text: tp.keineFehlenden }]
        : [{ art: "tabelle", spalten: [{ titel: tp.spalten.bezug }, { titel: tp.spalten.fehlt }], zeilen: fehlend }],
  });

  if (e.abschluss) quellen.add(`${tp.quellen.abschluss} ${jahr}: ${abschlussQuelle}`);
  for (const k of konten) if (k.quelle) quellen.add(`${tb.quellen.konto} ${k.konto} ${f.datum(k.stichtag)}: ${k.quelle}`);

  return {
    version: 1,
    art: "PRUEFUNGSUNTERLAGEN",
    titel: tp.titel,
    untertitel: fuelle(tp.untertitel, { name: e.gesellschaft.name, jahr, von: f.datum(beginn), bis: f.datum(ende) }) + (e.zeitraumQuelle === "kalenderjahr" ? ` (${tp.kalenderjahr})` : ""),
    mandant: e.mandant,
    umfang: e.gesellschaft.name,
    stichtag: ende,
    geschaeftsjahr: jahr,
    erstelltAm: e.erstelltAm.toISOString(),
    erstelltVon: e.erstelltVon,
    kennzeichnung: null,
    abschnitte,
    luecken: sammleLuecken(abschnitte, tb.unbekannt, (anzahl, beispiele) => fuelle(t.berichtswesen.gebuendelt, { anzahl, beispiele })),
    quellen: [...quellen],
    belege: belege.map((b) => ({ id: b.id, nummer: b.nummer, titel: b.titel, dateiname: b.dateiname, datum: b.datum, bezug: b.bezug })),
  };
}
