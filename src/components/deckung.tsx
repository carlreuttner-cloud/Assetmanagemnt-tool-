/**
 * Deckung Zins & Tilgung (src/lib/deckung.ts): Ergebnis je Gesellschaft als Ampel-Marke mit Satz,
 * Übertragsvorschlag, Hinweismarken und ⓘ-Herleitung. Server-Komponenten; genutzt in der
 * Monatsübersicht und auf der Seite Gesellschaftskonto.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { fuelle, type Texte } from "@/i18n";
import { hilfePfad } from "@/lib/datenhilfe";
import { monatsende } from "@/lib/datum";
import type { Deckung, DeckungStufe } from "@/lib/deckung";
import type { Formatierer } from "@/lib/format";
import { Hinweismarke, MitHerleitung, Unbekannt, type HerleitungDaten } from "./herleitung";
import { Marke, type Ton } from "./ui";

export const DECKUNG_TON: Record<DeckungStufe, Ton> = { reicht: "gut", uebertrag: "warnung", einzahlung: "schlecht", unbekannt: "neutral", keineRate: "neutral" };

/** Zeitraum der Rechnung als Text „01.11.2026 – 31.12.2026“. */
export const deckungZeitraumText = (d: Deckung, f: Formatierer) => `${f.datum(d.zeitraum.ende)} – ${f.datum(monatsende(d.zeitraum.bisMonat))}`;

/** Links zum Nachtragen fehlender Angaben (Kontostand, Kreditangaben, HV-Stand). */
export function deckungNachtragen(d: Deckung, gesellschaftId: string, t: Texte): Array<{ href: string; text: string }> {
  const td = t.monatsende.deckung;
  const e = d.ergebnis;
  if (e.stufe !== "unbekannt") return [];
  const liste: Array<{ href: string; text: string }> = [];
  if (e.konto) liste.push({ href: `/gesellschaftskonten?g=${gesellschaftId}`, text: td.nachtragenKonto });
  for (const k of d.kredite.filter((x) => x.fehlt.length > 0)) liste.push({ href: `/gesellschaften/kredite/${k.kreditId}`, text: `${td.nachtragenKredit}: ${k.bezeichnung}` });
  for (const k of d.hv.filter((x) => x.verfuegbar === null && e.hv.includes(x.haus))) liste.push({ href: `/haeuser/${k.hausId}#hv-konten`, text: `${td.nachtragenHv}: ${k.haus}` });
  return liste;
}

/** Herleitung des Ergebnisses: Formel, G, F, H und der Vergleich. */
export function deckungHerleitung(d: Deckung, t: Texte, f: Formatierer, gesellschaftId: string): HerleitungDaten {
  const td = t.monatsende.deckung;
  const w = td.werte;
  const werte: Array<[ReactNode, ReactNode]> = [[w.zeitraum, deckungZeitraumText(d, f)]];
  werte.push([w.konto, d.konto ? `${f.betrag(d.konto.betrag)} (${d.konto.art === "belegt" ? t.monatsende.belegt : t.monatsende.berechnet}, ${f.datum(d.konto.stichtag)})` : t.allgemein.unbekannt]);
  werte.push([w.faellig, d.faellig ? `${f.betrag(d.faellig)} (${w.zins} ${f.betrag(d.zins)} + ${w.tilgung} ${f.betrag(d.tilgung)}${d.schlusszahlung.isZero() ? "" : ` + ${w.schluss} ${f.betrag(d.schlusszahlung)}`})` : t.allgemein.unbekannt]);
  if (d.ueberdeckung) werte.push([w.ueberdeckung, f.betrag(d.ueberdeckung)]);
  if (d.ergebnis.stufe !== "reicht" && d.ergebnis.stufe !== "keineRate") {
    werte.push([w.hv, f.betrag(d.hvSumme)]);
    if (d.ueberdeckungMitHv) werte.push([w.mitHv, f.betrag(d.ueberdeckungMitHv)]);
  }
  if (d.mindestliquiditaet) werte.push([w.mindestliquiditaet, f.betrag(d.mindestliquiditaet)]);
  return {
    berechnung: td.formeln.ergebnis,
    werte,
    stichtag: f.datum(d.zeitraum.ende),
    fehlt: d.ergebnis.stufe === "unbekannt" ? [d.ergebnis.konto ? td.unbekanntKonto : null, ...d.ergebnis.raten, ...d.ergebnis.hv].filter(Boolean) : undefined,
    nachtragen: deckungNachtragen(d, gesellschaftId, t),
  };
}

/** Ergebnis: Ampel-Marke mit dem Satz, Übertragsvorschlag und Hinweismarken. */
export function DeckungErgebnis({ d, gesellschaftId, t, f, kompakt = false }: { d: Deckung; gesellschaftId: string; t: Texte; f: Formatierer; kompakt?: boolean }) {
  const td = t.monatsende.deckung;
  const e = d.ergebnis;
  const herleitung = deckungHerleitung(d, t, f, gesellschaftId);
  let satz: ReactNode;
  let unter: ReactNode = null;
  if (e.stufe === "reicht") satz = fuelle(td.satzReicht, { betrag: f.betragGanz(e.puffer) });
  else if (e.stufe === "keineRate") satz = td.satzKeineRate;
  else if (e.stufe === "uebertrag") {
    satz = e.uebertraege.length === 1 ? fuelle(td.satzUebertrag, { betrag: f.betragGanz(e.fehlbetrag), haus: e.uebertraege[0].haus }) : fuelle(td.satzUebertragMehrere, { betrag: f.betragGanz(e.fehlbetrag) });
    unter = (
      <>
        {e.uebertraege.length > 1 && (
          <ul className="space-y-0.5">
            {e.uebertraege.map((u) => (
              <li key={u.hvKontoId}>{fuelle(td.uebertragZeile, { betrag: f.betragGanz(u.betrag), haus: u.haus })}</li>
            ))}
          </ul>
        )}
        <div>
          <MitHerleitung wert={fuelle(td.danachPuffer, { betrag: f.betragGanz(e.pufferNach) })} herleitung={{ berechnung: td.formeln.pufferNach }} t={t} />
        </div>
      </>
    );
  } else if (e.stufe === "einzahlung") {
    satz = e.hvSumme.isZero() ? fuelle(td.satzEinzahlungOhneHv, { betrag: f.betragGanz(e.betrag) }) : fuelle(td.satzEinzahlung, { betrag: f.betragGanz(e.betrag), hv: f.betragGanz(e.hvSumme) });
    if (e.uebertraege.length > 0)
      unter = (
        <ul className="space-y-0.5">
          {e.uebertraege.map((u) => (
            <li key={u.hvKontoId}>{fuelle(td.uebertragZeile, { betrag: f.betragGanz(u.betrag), haus: u.haus })}</li>
          ))}
        </ul>
      );
  } else {
    satz = e.konto ? td.unbekanntKonto : e.raten.length ? fuelle(td.unbekanntRate, { kredite: e.raten.join(", ") }) : fuelle(td.unbekanntHv, { betrag: f.betragGanz(e.fehlbetrag), haeuser: e.hv.join(", ") });
    if (e.uebertraege.length > 0)
      unter = (
        <>
          <div>{td.teilvorschlag}</div>
          <ul className="space-y-0.5">
            {e.uebertraege.map((u) => (
              <li key={u.hvKontoId}>{fuelle(td.uebertragZeile, { betrag: f.betragGanz(u.betrag), haus: u.haus })}</li>
            ))}
          </ul>
        </>
      );
  }
  const nachtragen = deckungNachtragen(d, gesellschaftId, t);
  const marken: ReactNode[] = [];
  const hvGebraucht = e.stufe === "uebertrag" || e.stufe === "einzahlung" || (e.stufe === "unbekannt" && e.hv.length > 0);
  if (d.unterMindest && d.mindestliquiditaet) marken.push(<Hinweismarke key="m">{fuelle(td.unterMindest, { betrag: f.betragGanz(d.mindestliquiditaet) })}</Hinweismarke>);
  if (e.stufe === "uebertrag" && d.hvFehlt.length) marken.push(<Hinweismarke key="hf">{fuelle(td.hvFehltZusatz, { haeuser: d.hvFehlt.join(", ") })}</Hinweismarke>);
  if (d.schlusszahlung.greaterThan(0)) marken.push(<Hinweismarke key="s">{fuelle(td.schlusszahlung, { kredite: d.kredite.filter((k) => k.schlusszahlung.greaterThan(0)).map((k) => k.bezeichnung).join(", ") })}</Hinweismarke>);
  if (hvGebraucht) {
    for (const k of d.hv.filter((x) => x.veraltet && x.stand)) marken.push(<Hinweismarke key={`v${k.hvKontoId}`}>{`${k.haus}: ${fuelle(td.standVom, { datum: f.datum(k.stand!.stichtag) })}`}</Hinweismarke>);
    if (d.ohneMindestbestand.length > 0) {
      const erstes = d.hv.find((k) => k.mindestbestand === null)!;
      marken.push(
        <Link key="mb" href={hilfePfad({ feld: "mindestbestandHv", id: erstes.hausId })} className="hover:underline">
          <Hinweismarke>{td.ohneMindestbestand}</Hinweismarke>
        </Link>,
      );
    }
  }
  for (const s of d.spaeter) marken.push(<Hinweismarke key={`sp${s.kreditId}`}>{fuelle(td.spaeter[s.zahlweise as "HALBJAEHRLICH" | "JAEHRLICH"], { datum: f.datum(s.monat), betrag: s.betrag ? f.betragGanz(s.betrag) : t.allgemein.unbekannt, kredit: s.bezeichnung })}</Hinweismarke>);
  return (
    <div data-deckung={e.stufe}>
      <MitHerleitung wert={<Marke ton={DECKUNG_TON[e.stufe]}>{td.stufen[e.stufe]}</Marke>} herleitung={herleitung} t={t} />{" "}
      <span className={e.stufe === "einzahlung" ? "font-medium text-red-700" : e.stufe === "unbekannt" ? "italic text-slate-600" : undefined}>{satz}</span>
      {unter && <div className="mt-1 text-xs text-slate-600">{unter}</div>}
      {!kompakt && nachtragen.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-x-3 text-xs">
          {nachtragen.map((n) => (
            <Link key={n.href} href={n.href} className="text-teal-700 hover:underline">
              {n.text}
            </Link>
          ))}
        </div>
      )}
      {marken.length > 0 && <div className="mt-1 flex flex-wrap gap-1 text-xs">{marken}</div>}
    </div>
  );
}

export { Unbekannt };

/** Ergebniszeile „Deckung Zins & Tilgung“ für die Gesellschaftsseite und die Gesellschaftskonten (dieselbe Rechnung wie /monatsende). */
export function DeckungKurz({ d, gesellschaftId, t, f }: { d: Deckung; gesellschaftId: string; t: Texte; f: Formatierer }) {
  const td = t.monatsende.deckung;
  return (
    <div className="flex flex-wrap items-start justify-between gap-3" data-deckung-kurz>
      <div>
        {d.zeitraum.zahltermin !== null && <div className="mb-1 text-sm text-slate-600">{`${td.spalten.zahltermin} ${f.datum(monatsende(d.zeitraum.zahltermin))}`}</div>}
        <DeckungErgebnis d={d} gesellschaftId={gesellschaftId} t={t} f={f} />
      </div>
      <Link href={`/monatsende?g=${gesellschaftId}#g-${gesellschaftId}`} className="text-sm text-teal-700 hover:underline">
        {td.zurListe}
      </Link>
    </div>
  );
}
