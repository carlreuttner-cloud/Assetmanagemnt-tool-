import Link from "next/link";
import { Balkendiagramm, Liniendiagramm, Wasserfall } from "@/components/diagramme";
import { Begriff, Glossar, Kennzahl, MitHerleitung, Unbekannt } from "@/components/herleitung";
import { Kachel, Karte, Gekuerzt, Leer, Marke, Reiter, Seitenkopf, Tabelle, rechts, MieteZelle } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { formatMonat, monatsende, monatsNummer } from "@/lib/datum";
import { ladeRechengrundlage } from "@/lib/daten/portfolio";
import { dezimal, type Decimal } from "@/lib/geld";
import { formatierer } from "@/lib/format";
import { gruppenKennzahlen, zeitreihe, zinsbindungsProfil } from "@/lib/kennzahlen";
import { statusWerte, type Warnung } from "@/lib/warnungen";
import { ladeWarnungen, warnungSchluessel, warnungText } from "@/lib/daten/warnungen";
import { offeneAufgabenJeSchluessel } from "@/lib/daten/aufgaben";
import { AufgabeKnopf } from "./aufgaben/aufgabe-knopf";
import { LeerstandKreis, LeerstandZelle } from "@/components/nutzungsart";
import { SeitLogin, SeitLoginZeile, ladeSeitLogin } from "@/components/seit-login";
import { CovenantZeile, Verlaufslinie, Vorjahr, covenantGrenzen, designZusatz } from "@/components/kennzahl-verlauf";
import { BEDEUTUNG_FARBE } from "@/lib/farben";
import { LeverageWert, WaltWert } from "@/components/ertrag";
import { durchschnittszins, waleNachArt } from "@/lib/ertrag";
import { AmpelPunkt, Punkt } from "@/components/ampel";
import { ampelMitSchwelle, type AmpelStufe } from "@/lib/schwellen";
import { MATRIX_SPALTEN, matrixZeile, mietbruecke, strengsteGrenzen } from "@/lib/auswertung";
import { restschuldNachweis, zinsbindung } from "@/lib/kredit";
import { monatsmieteBasis } from "@/lib/rueckstand";
import { ladeMietpotenzial } from "@/lib/daten/mietpotenzial";

const MAX_WARNUNGEN = 12;
/** höchstens so viele dringende Warnungen stehen in der Statuszeile */
const MAX_STATUS = 3;

/** Überschrift eines Abschnitts der Übersicht */
function Abschnitt({ id, titel, children }: { id: string; titel: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-3">
      <h2 id={id} className="text-sm font-semibold uppercase tracking-wide text-slate-500">
        {titel}
      </h2>
      {children}
    </section>
  );
}

export default async function UebersichtSeite({ searchParams }: PageProps<"/">) {
  const kontext = await pruefeZugriff("uebersicht");
  const t = texte(kontext.mandant.sprache);
  const tu = t.uebersicht;
  const tk = t.kennzahlen;
  const f = formatierer(kontext.mandant);
  const stichtag = ansichtStichtag(kontext);
  const sp = await searchParams;
  const { haeuser, kredite, referenzwerte, sicht } = await ladeRechengrundlage(kontext, { bereich: true });

  if (haeuser.length === 0 && kredite.length === 0) {
    return (
      <div>
        <Seitenkopf titel={tu.titel} beschreibung={t.seiten.uebersicht} />
        <Leer
          aktionen={[
            ...(darf(kontext.rechte, "gesellschaften", "schreiben") ? [{ href: "/gesellschaften/neu", text: t.leerZustand.gesellschaftAnlegen }] : []),
            ...(darf(kontext.rechte, "import", "schreiben") ? [{ href: "/import", text: t.leerZustand.importieren }] : []),
          ]}
        >
          {t.leerZustand.uebersicht}
        </Leer>
      </div>
    );
  }

  const gesamt = gruppenKennzahlen(haeuser, kredite, referenzwerte, stichtag);
  const [{ warnungen, arten, gesellschaften, link, covenants, liquiditaet, deckung }, offeneAufgaben, potenzial] = await Promise.all([
    ladeWarnungen(kontext, stichtag, { haeuser, kredite, referenzwerte, sicht }),
    darf(kontext.rechte, "uebersicht", "schreiben") ? offeneAufgabenJeSchluessel(kontext) : null,
    ladeMietpotenzial(kontext, haeuser, stichtag),
  ]);

  const details = kontext.rechte.hausverwaltungsdetails;
  const darfGesellschaften = darf(kontext.rechte, "gesellschaften");

  // Verlauf: 24 Monate zurück (nur belegte Werte; Planwerte je Kredit auf der Kreditseite)
  const jetzt = monatsNummer(stichtag);
  const vergangen = Array.from({ length: 25 }, (_, i) => monatsende(jetzt - 24 + i));
  const reiheVorher = zeitreihe(haeuser, kredite, [...vergangen.slice(0, -1), stichtag]);
  const profil = zinsbindungsProfil(kredite, stichtag);
  const covenantDaten = covenants;
  const jeGesellschaft = gesellschaften
    .map((g) => {
      const hs = haeuser.filter((h) => h.gesellschaftId === g.id);
      const ks = kredite.filter((k) => k.gesellschaftId === g.id);
      const k = gruppenKennzahlen(hs, ks, referenzwerte, stichtag);
      const kIds = new Set(ks.map((x) => x.id));
      const plan = liquiditaet.find((l) => l.id === g.id)?.plan ?? null;
      const zeile = matrixZeile(
        k,
        statusWerte(g.id, haeuser, kredite, covenantDaten, referenzwerte, stichtag, details),
        strengsteGrenzen(covenantDaten.filter((c) => kIds.has(c.kreditId))),
        plan,
        stichtag,
        ks.length > 0,
      );
      return { g, k, zeile };
    })
    .filter((x) => x.k.haeuser > 0 || !x.k.restschuld.isZero());

  const filter = arten.find((a) => a === sp.warnung) ?? null;
  const gefiltert = filter ? warnungen.filter((w) => w.art === filter) : warnungen;
  const alle = sp.alle === "1";
  const sichtbar = alle ? gefiltert : gefiltert.slice(0, MAX_WARNUNGEN);
  const text = (w: Warnung) => warnungText(w, t, f, stichtag);
  const query = (warnung: string | null, mitAlle = false) => {
    const q = new URLSearchParams();
    if (warnung) q.set("warnung", warnung);
    if (mitAlle) q.set("alle", "1");
    const s = q.toString();
    return s ? `/?${s}#warnungen` : "/#warnungen";
  };

  const p = { k: gesamt, t, f, stichtag };
  // Vorjahreswert und Covenant-Grenzen unter den Kennzahlen; Verlaufslinie (letzte 12 Monate der Entwicklung) nur im Design „Modern“
  const z = designZusatz(haeuser, kredite, stichtag, { mitVerlauf: kontext.design?.art === "MODERN", verlauf: reiheVorher.slice(-12) });
  const zp = { z, t, f };
  const seitLogin = await ladeSeitLogin({ kontext, t, f, stichtag, grundlage: { haeuser, kredite, referenzwerte }, covenants, warnungen });
  const gesamtMiete = jeGesellschaft.reduce((s, x) => s.plus(x.k.sollJahr), dezimal(0));

  // --- 1. Statuszeile ------------------------------------------------------------
  const dringend = warnungen.filter((w) => w.stufe === "hoch");
  const beobachten = warnungen.length - dringend.length;
  const status: AmpelStufe = dringend.length > 0 ? "rot" : beobachten > 0 ? "gelb" : "gruen";
  const statusText =
    status === "rot"
      ? dringend.length === 1 ? tu.status.rotEins : fuelle(tu.status.rot, { anzahl: dringend.length })
      : status === "gelb"
        ? beobachten === 1 ? tu.status.gelbEins : fuelle(tu.status.gelb, { anzahl: beobachten })
        : tu.status.gruen;
  const lueckeVw = gesamt.luecken.verkehrswert;
  const lueckeKosten = gesamt.luecken.bewirtschaftung;
  const hausZahl = gesamt.haeuser;

  // --- Ampeln aus den zentralen Schwellen, strenger Covenant gewinnt ---------------
  const grenzen = strengsteGrenzen(covenantDaten);
  const kreditName = (kennzahl: "LTV" | "DSCR", wert: Decimal | null) => {
    if (!wert) return null;
    const c = covenantDaten.find((x) => x.kennzahl.trim().toUpperCase() === kennzahl && x.schwellenwert?.equals(wert));
    return c ? (kredite.find((k) => k.id === c.kreditId)?.bezeichnung ?? null) : null;
  };
  const ampelLtv = ampelMitSchwelle(gesamt.ltv, "ltv", grenzen.ltv);
  const ampelDscr = ampelMitSchwelle(gesamt.dscr, "dscr", grenzen.dscr);
  const ampelLeer = ampelMitSchwelle(gesamt.leerstandQuote, "leerstand");
  const prozent1 = (w: Decimal) => f.prozent(w, w.isInteger() ? 0 : 1);
  const zahl2 = (w: Decimal) => f.zahl(w, 2);
  const tonVon = (e: { ampel: AmpelStufe } | null) => (e?.ampel === "rot" ? ("schlecht" as const) : e?.ampel === "gelb" ? ("warnung" as const) : undefined);

  // Vorjahr: Veränderung des Verkehrswerts in € und %
  const vwVorjahr = z.vorjahr?.verkehrswert ?? null;
  const vwAenderung = gesamt.verkehrswert !== null && vwVorjahr !== null && !vwVorjahr.isZero() && gesamt.luecken.verkehrswert.fehlend === 0 ? gesamt.verkehrswert.minus(vwVorjahr) : null;

  // Cashflow: nach Kapitaldienst, ohne vollständige Kosten „vor Bewirtschaftungskosten“
  const cf = gesamt.cashflow ?? gesamt.cashflowVorKosten;

  // --- 3. Risiken ---------------------------------------------------------------
  const rueckstandMieten = (() => {
    const { miete } = monatsmieteBasis(gesamt.istMonat, gesamt.sollMonat);
    return miete ? gesamt.rueckstand.dividedBy(miete) : null;
  })();
  const bindungen = kredite
    .map((k) => ({ k, zb: zinsbindung(k, stichtag), rest: restschuldNachweis(k, stichtag) }))
    .filter((x) => x.zb.bis !== null && x.rest?.herkunft !== "nichtAusgezahlt" && (x.rest === null || x.rest.betrag.greaterThan(0)))
    .sort((a, b) => (a.zb.bis! < b.zb.bis! ? -1 : a.zb.bis! > b.zb.bis! ? 1 : 0));
  const naechste = bindungen[0] ?? null;
  const naechsteMonate = naechste ? dezimal(naechste.zb.monate!) : null;
  const ampelZins = ampelMitSchwelle(naechsteMonate, "zinsbindung");
  const faelligJahr = Number(stichtag.slice(0, 4)) + 1;
  const faellig = bindungen.filter((x) => x.zb.bis! <= `${faelligJahr}-12-31`);
  const faelligSumme = faellig.reduce((s, x) => (x.rest ? s.plus(x.rest.betrag) : s), dezimal(0));
  const faelligUnbekannt = faellig.filter((x) => x.rest === null).length;
  const wann = (monate: number) => (monate < 0 ? tu.zinsbindungAbgelaufenKurz : monate === 0 ? tu.diesenMonat : monate === 1 ? tu.inEinemMonat : fuelle(tu.inMonaten, { monate }));
  const wale = waleNachArt(haeuser, stichtag);
  const gewerbe = wale.GEWERBE.vertraege > 0;
  const zins = durchschnittszins(kredite, referenzwerte, stichtag);

  // --- 5. Mietbrücke kompakt ------------------------------------------------------
  const tb = t.auswertungen.bruecken;
  const bruecke = mietbruecke(gesamt);

  return (
    <div className="space-y-8">
      <Seitenkopf titel={tu.titel} beschreibung={`${t.seiten.uebersicht} ${fuelle(tu.stand, { datum: f.datum(stichtag) })}`} />

      {/* 1. Statuszeile: Ampelpunkt, dringende Warnungen, Vollständigkeit, seit dem letzten Login */}
      <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4" data-statuszeile>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Punkt ampel={status} />
          <span className="font-semibold text-slate-900">{statusText}</span>
          {warnungen.length > 0 && (
            <a href="#warnungen" className="text-sm text-slate-700 underline">
              {tu.status.alleAnzeigen}
            </a>
          )}
        </div>
        {dringend.length > 0 && (
          <ul className="space-y-0.5 text-sm" data-status-warnungen>
            {dringend.slice(0, MAX_STATUS).map((w, i) => {
              const ziel = link(w);
              return (
                <li key={i} className="flex flex-wrap gap-x-2">
                  <span className="text-xs font-medium uppercase tracking-wide text-slate-500">{tu.arten[w.art]}</span>
                  {ziel.href ? (
                    <Link href={ziel.href} className="font-medium hover:underline">
                      {ziel.name}
                    </Link>
                  ) : (
                    <span className="font-medium">{ziel.name}</span>
                  )}
                  <span className="min-w-0 text-slate-600">{text(w)}</span>
                </li>
              );
            })}
          </ul>
        )}
        {deckung.uebertrag + deckung.einzahlung > 0 && deckung.zahltermin && (
          <p className="text-sm" data-deckung-zeile>
            <span className="text-slate-700">{fuelle(tu.deckungZeile, { datum: f.datum(deckung.zahltermin), uebertrag: deckung.uebertrag, einzahlung: deckung.einzahlung })}</span>{" "}
            <Link href="/monatsende" className="underline">
              {tu.deckungLink}
            </Link>
          </p>
        )}
        {(lueckeVw.fehlend > 0 || lueckeKosten.fehlend > 0) && (
          <p className="text-xs text-slate-500" data-vollstaendigkeit>
            {[
              lueckeVw.fehlend > 0 ? fuelle(tu.status.ohneVerkehrswert, { fehlend: lueckeVw.fehlend, gesamt: hausZahl }) : null,
              lueckeKosten.fehlend > 0 ? fuelle(tu.status.ohneKosten, { fehlend: lueckeKosten.fehlend, gesamt: hausZahl }) : null,
            ]
              .filter(Boolean)
              .join(" · ")}{" "}
            ·{" "}
            <Link href="/fehlende-daten" className="underline">
              {tu.status.fehlendeDaten}
            </Link>
          </p>
        )}
        <div className="pt-4">
          <SeitLoginZeile d={seitLogin} t={t} f={f} />
        </div>
      </div>

      {/* 2. Auf einen Blick: vier Fragen */}
      <Abschnitt id="blick" titel={tu.abschnitte.blick}>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" data-kacheln-gross>
          <Kachel
            gross
            frage={tu.fragen.wert}
            titel={tk.verkehrswert}
            href="/bewertung"
            hrefText={tu.kachelLinks.wert}
            wert={<Kennzahl art="verkehrswert" {...p} ganz />}
            vergleich={<Vorjahr {...zp} art="verkehrswert" format={f.betragGanz} />}
            verlauf={<Verlaufslinie z={z} art="verkehrswert" name={tk.verkehrswert} einheit="€" t={t} />}
            unter={
              <>
                {vwAenderung !== null && vwVorjahr !== null && (
                  <div data-design-zusatz>
                    {fuelle(tu.vorjahrAenderung, { betrag: `${vwAenderung.isNegative() ? "" : "+"}${f.betragGanz(vwAenderung)}`, prozent: `${vwAenderung.isNegative() ? "" : "+"}${f.prozent(vwAenderung.dividedBy(vwVorjahr).times(100), 1)}` })}
                  </div>
                )}
                <div>
                  {tk.kaufpreis}: <Kennzahl art="kaufpreis" {...p} ganz />
                </div>
              </>
            }
          />
          <Kachel
            gross
            frage={tu.fragen.schulden}
            titel={<Begriff k="Restschuld" t={t}>{tk.restschuld}</Begriff>}
            href="/kreditspiegel"
            hrefText={tu.kachelLinks.schulden}
            ampel={<AmpelPunkt e={ampelLtv} t={t} format={prozent1} kredit={kreditName("LTV", grenzen.ltv)} />}
            wert={<Kennzahl art="restschuld" {...p} ganz />}
            vergleich={<Vorjahr {...zp} art="restschuld" format={f.betragGanz} />}
            verlauf={<Verlaufslinie z={z} art="restschuld" name={tk.restschuld} einheit="€" t={t} />}
            unter={
              <>
                <div>
                  <Begriff k="LTV" t={t} />: <Kennzahl art="ltv" {...p} />
                </div>
                <CovenantZeile g={covenantGrenzen(covenants, "LTV")} kennzahl={<Begriff k="LTV" t={t} />} format={prozent1} t={t} />
              </>
            }
            mehr={
              <>
                <div>
                  <Begriff k="DebtYieldNoi" t={t}>{tk.debtYieldNoi}</Begriff>: <Kennzahl art="debtYieldNoi" {...p} />
                </div>
                <div>
                  <Begriff k="DebtYield" t={t}>{tk.debtYieldIst}</Begriff>: <Kennzahl art="debtYieldIst" {...p} />
                </div>
              </>
            }
            ton={tonVon(ampelLtv)}
          />
          <Kachel
            gross
            frage={tu.fragen.rein}
            titel={
              <>
                {tk.istMieteJahr} (<Begriff k="JNKM" t={t} />)
              </>
            }
            href="/mieter"
            hrefText={tu.kachelLinks.rein}
            wert={<Kennzahl art="istJahr" {...p} />}
            vergleich={<Vorjahr {...zp} art="sollJahr" format={f.betrag} />}
            verlauf={<Verlaufslinie z={z} art="sollJahr" name={tk.sollMieteJahr} einheit="€" t={t} />}
            unter={
              <>
                <div>
                  {tk.sollMieteJahr}: <Kennzahl art="sollJahr" {...p} />
                </div>
                <div>
                  <Begriff k="NOI" t={t}>{tk.noi}</Begriff>: <Kennzahl art="noi" {...p} ganz />
                </div>
              </>
            }
            mehr={
              <>
                <div>
                  {tk.sollMieteMonat}: <Kennzahl art="sollMonat" {...p} />
                </div>
                <div>
                  {tk.bewirtschaftungskosten}: <Kennzahl art="bewirtschaftung" {...p} ganz />
                </div>
              </>
            }
          />
          <Kachel
            gross
            frage={tu.fragen.uebrig}
            titel={
              <>
                <Begriff k="CashflowNachKapitaldienst" t={t}>{gesamt.cashflow === null ? tk.cashflowVorKosten : tk.cashflow}</Begriff> {tu.proJahr}
              </>
            }
            href="/auswertungen?ansicht=bruecken"
            hrefText={tu.kachelLinks.uebrig}
            ampel={<AmpelPunkt e={ampelDscr} t={t} format={zahl2} kredit={kreditName("DSCR", grenzen.dscr)} />}
            wert={<Kennzahl art="cashflow" {...p} ganz />}
            ton={cf !== null && cf.isNegative() ? "schlecht" : undefined}
            unter={
              <>
                <div>
                  <Begriff k="DSCR" t={t} />: <Kennzahl art="dscr" {...p} /> · <Begriff k="ICR" t={t} />: <Kennzahl art="icr" {...p} />
                </div>
                <CovenantZeile g={covenantGrenzen(covenants, "DSCR")} kennzahl={<Begriff k="DSCR" t={t} />} format={zahl2} t={t} />
              </>
            }
            mehr={
              <div>
                <Begriff k="Kapitaldienst" t={t}>{tk.kapitaldienstJahr}</Begriff>: <Kennzahl art="kapitaldienst" {...p} ganz />
              </div>
            }
          />
        </div>
      </Abschnitt>

      {/* 3. Risiken */}
      <Abschnitt id="risiken" titel={tu.abschnitte.risiken}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5" data-kacheln-klein>
          <Kachel
            titel={<Begriff k="Leerstand" t={t}>{tk.leerstandFlaeche}</Begriff>}
            ampel={<AmpelPunkt e={ampelLeer} t={t} format={prozent1} />}
            wert={
              <span className="flex items-center gap-3">
                <Kennzahl art="leerstand" {...p} />
                <LeerstandKreis nachArt={gesamt.nachArt} t={t} f={f} groesse={40} />
              </span>
            }
            unter={`${gesamt.leereEinheiten} / ${gesamt.einheiten} ${tk.einheiten}`}
            mehr={
              <>
                <div>
                  {`${tk.erwartetLeer}: `}
                  <Kennzahl art="erwartetLeerMonat" {...p} /> ({t.allgemein.jahr} {f.jahresmiete(gesamt.erwartetLeerMonat)})
                </div>
                <LeerstandKreis nachArt={gesamt.nachArt} t={t} f={f} groesse={64} legende />
              </>
            }
            ton={tonVon(ampelLeer)}
          />
          {details && (
            <Kachel
              titel={tk.rueckstand}
              wert={kontext.standZum ? <Unbekannt t={t} grund={t.stand.rueckstandHinweis} /> : f.betrag(gesamt.rueckstand)}
              ton={gesamt.rueckstand.greaterThan(0) ? "schlecht" : undefined}
              unter={!kontext.standZum && rueckstandMieten !== null && gesamt.rueckstand.greaterThan(0) ? fuelle(tu.monatsmieten, { anzahl: f.zahl(rueckstandMieten, 1) }) : undefined}
            />
          )}
          {kredite.length > 0 && (
            <Kachel
              titel={<Begriff k="Zinsbindung" t={t}>{tu.naechsteZinsbindung}</Begriff>}
              ampel={<AmpelPunkt e={ampelZins} t={t} format={(w) => fuelle(tu.inMonaten, { monate: w.toFixed(0) })} />}
              ton={tonVon(ampelZins)}
              wert={naechste ? f.datum(naechste.zb.bis) : <span className="text-base font-normal text-slate-500">{tu.keineZinsbindung}</span>}
              unter={
                naechste ? (
                  <>
                    <div>
                      {wann(naechste.zb.monate!)} ·{" "}
                      {fuelle(tu.zinsbindungRest, { betrag: naechste.rest ? f.betragGanz(naechste.rest.betrag) : t.allgemein.unbekannt })}
                    </div>
                    <div>
                      {fuelle(tu.faelligBis, { jahr: faelligJahr, betrag: f.betragGanz(faelligSumme) })}
                      {faelligUnbekannt > 0 && <span className="ml-1 text-amber-700">({t.allgemein.unvollstaendig})</span>}
                    </div>
                    <Link href="/refinanzierung" className="underline">
                      {tu.zurRefinanzierung}
                    </Link>
                  </>
                ) : undefined
              }
            />
          )}
          {gewerbe && (
            <Kachel
              titel={<Begriff k="WALT" t={t}>{tk.waltGewerbe}</Begriff>}
              wert={<WaltWert w={wale.GEWERBE} t={t} f={f} stichtag={stichtag} />}
              unter={
                <>
                  {wale.GEWERBE.profilProzent.bis12 !== null && <div>{fuelle(tk.auslauf12, { anteil: f.prozent(wale.GEWERBE.profilProzent.bis12, 1) })}</div>}
                  {wale.GEWERBE.anteilUnbefristet !== null && <div>{fuelle(tk.anteilUnbefristet, { anteil: f.prozent(wale.GEWERBE.anteilUnbefristet, 1) })}</div>}
                  {wale.GEWERBE.waltOptionen !== null && (
                    <div>
                      {tk.waltOptionen}: <WaltWert w={wale.GEWERBE} t={t} f={f} stichtag={stichtag} optionen />
                    </div>
                  )}
                </>
              }
            />
          )}
          {kredite.length > 0 && (
            <Kachel
              titel={<Begriff k="Durchschnittszins" t={t}>{tk.durchschnittszins}</Begriff>}
              wert={zins.wert === null ? <Unbekannt t={t} /> : f.prozent(zins.wert, 2)}
              unter={
                <>
                  <Begriff k="LeverageSpread" t={t}>{tk.leverageSpread}</Begriff>: <LeverageWert k={gesamt} zins={zins} t={t} f={f} pfeil />
                </>
              }
            />
          )}
        </div>
      </Abschnitt>

      {/* 4. Rendite */}
      <Abschnitt id="rendite" titel={tu.abschnitte.rendite}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" data-kacheln-klein>
          <Kachel
            titel={<Begriff k="NOIRendite" t={t}>{tk.noiRendite}</Begriff>}
            wert={<Kennzahl art="noiRendite" {...p} />}
            unter={
              <>
                <div>
                  <Begriff k="NIY" t={t}>{tk.niy}</Begriff>: <Kennzahl art="niy" {...p} />
                </div>
                <div>
                  <Begriff k="BAR" t={t}>{tk.bruttoanfangsrendite}</Begriff>: <Kennzahl art="bruttoanfangsrendite" {...p} />
                </div>
              </>
            }
          />
          <Kachel
            titel={<Begriff k="Kaufpreisfaktor" t={t}>{tk.kaufpreisfaktor}</Begriff>}
            wert={<Kennzahl art="kaufpreisfaktor" {...p} />}
            unter={
              <>
                {tk.mietrendite}: <Kennzahl art="mietrendite" {...p} />
              </>
            }
          />
          {potenzial && (
            <Kachel
              titel={tu.mietpotenzial}
              wert={
                <MitHerleitung
                  wert={f.betragGanz(potenzial.summe)}
                  herleitung={{ berechnung: tu.mietpotenzialFormel, quelle: tu.mietpotenzialQuelle, stichtag: f.datum(stichtag) }}
                  t={t}
                />
              }
              unter={fuelle(tu.mietpotenzialUnter, { anzahl: potenzial.mitMarkt, gesamt: potenzial.gesamt })}
            />
          )}
          <Kachel titel={tu.eigenkapital} wert={<Kennzahl art="eigenkapital" {...p} ganz />} unter={fuelle(tu.eigenkapitalUnter, { haeuser: gesamt.haeuser, kredite: kredite.length })} />
        </div>
      </Abschnitt>

      {/* 5. Mietbrücke kompakt */}
      <Karte
        titel={tu.bruecke}
        aktionen={
          <Link href="/auswertungen?ansicht=bruecken" className="text-sm text-slate-700 underline">
            {tu.brueckeLink}
          </Link>
        }
      >
        <div className="max-w-3xl">
          <Wasserfall
            schritte={bruecke.map((s) => ({
              name: s.schluessel === "cashflow" && s.vorKosten ? tb.cashflowVorKostenKurz : tb.schritte[s.schluessel],
              titel: tb.lang[s.schluessel],
              wert: s.wert,
              art: s.art,
              ohneWirkung: s.schluessel === "bewirtschaftung" || s.schluessel === "noi",
            }))}
            format={(w) => f.betragGanz(w)}
            formatKurz={(w) => f.betragKurz(w)}
            unbekannt={t.allgemein.unbekannt}
          />
        </div>
      </Karte>

      <SeitLogin d={seitLogin} t={t} f={f} stichtag={stichtag} link={link} />

      <div id="warnungen">
        <Karte titel={`${tu.warnungen} (${warnungen.length})`}>
          <Reiter
            eintraege={[
              { href: query(null), text: fuelle(tu.filterAlle, { anzahl: warnungen.length }), aktiv: filter === null },
              ...arten.map((a) => ({
                href: query(a),
                text: `${tu.arten[a]} (${warnungen.filter((w) => w.art === a).length})`,
                aktiv: filter === a,
              })),
            ]}
          />
          {gefiltert.length === 0 ? (
            <Leer>{tu.keineWarnungen}</Leer>
          ) : (
            <ul className="divide-y divide-slate-100">
              {sichtbar.map((w, i) => {
                const ziel = link(w);
                return (
                  <li
                    key={i}
                    className="grid grid-cols-[6rem_minmax(0,1fr)] items-baseline gap-x-3 gap-y-0.5 py-2 text-sm lg:grid-cols-[6rem_11rem_minmax(0,16rem)_minmax(0,1fr)]"
                    data-warnung
                  >
                    <span>
                      <Marke ton={w.stufe === "hoch" ? "schlecht" : "warnung"}>{tu.stufen[w.stufe]}</Marke>
                    </span>
                    <Gekuerzt text={tu.arten[w.art]} className="text-xs font-medium uppercase tracking-wide text-slate-500" />
                    <span className="col-start-2 min-w-0 break-words lg:col-start-auto">
                      {ziel.href ? (
                        <Link href={ziel.href} className="font-medium hover:underline">
                          {ziel.name}
                        </Link>
                      ) : (
                        <span className="font-medium">{ziel.name}</span>
                      )}
                    </span>
                    <span className="col-start-2 min-w-0 text-slate-600 lg:col-start-auto">
                      {text(w)}
                      {offeneAufgaben && (
                        <span className="ml-2 inline-block align-middle">
                          <AufgabeKnopf art="warnung" schluessel={warnungSchluessel(w)} offen={offeneAufgaben} t={t} />
                        </span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {!alle && gefiltert.length > MAX_WARNUNGEN && (
            <Link href={query(filter, true)} className="mt-2 inline-block text-sm text-slate-700 underline">
              {fuelle(tu.alleAnzeigen, { anzahl: gefiltert.length })}
            </Link>
          )}
          <p className="mt-3 text-xs text-slate-500">{tu.schwellenHinweis}</p>
        </Karte>
      </div>

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-5">
        <Karte titel={tu.entwicklung} className="xl:col-span-3">
          <Liniendiagramm
            reihen={[
              { name: tk.verkehrswert, punkte: reiheVorher.map((x) => ({ x: x.datum, y: x.verkehrswert })) },
              { name: tu.restschuldBelegt, punkte: reiheVorher.map((x) => ({ x: x.datum, y: x.restschuld })) },
            ]}
            formatY={(w) => f.betragKurz(w)}
            formatX={(d) => formatMonat(d)}
            ab0
          />
          <p className="mt-2 text-xs text-slate-500">{tu.entwicklungHinweis}</p>
        </Karte>
        <Karte titel={tu.zinsbindungsprofil} className="xl:col-span-2">
          <Balkendiagramm
            balken={profil.map((g) => ({
              name: g.jahr === "variabel" ? tu.variabel : g.jahr,
              wert: g.restschuld,
              zusatz:
                (g.anzahl === 1 ? tu.einKredit : fuelle(tu.kreditAnzahl, { anzahl: g.anzahl })) +
                (g.ohneBeleg > 0 ? ` · ${fuelle(tu.ohneBeleg, { anzahl: g.ohneBeleg })}` : ""),
              farbe: g.jahr === "variabel" ? BEDEUTUNG_FARBE.variabel : Number(g.jahr) <= Number(stichtag.slice(0, 4)) + 1 ? BEDEUTUNG_FARBE.negativ : BEDEUTUNG_FARBE.gut,
            }))}
            format={(w) => f.betragKurz(w)}
          />
        </Karte>
      </div>

      <Karte
        titel={tu.gesellschaften}
        aktionen={
          <Link href="/auswertungen?ansicht=ampel" className="text-sm text-slate-700 underline">
            {tu.ampelLink}
          </Link>
        }
      >
        <Tabelle>
          <thead>
            <tr>
              <th>{t.gesellschaften.name}</th>
              <th>{tu.ampelSpalte}</th>
              <th className={rechts}>{tk.verkehrswert}</th>
              <th className={rechts}>{tk.restschuld}</th>
              <th className={rechts}>
                <Begriff k="LTV" t={t} />
              </th>
              <th className={rechts}>
                {tk.sollMiete} ({t.allgemein.monat} / {t.allgemein.jahr})
              </th>
              <th className={rechts}>{tu.anteilMiete}</th>
              <th className={rechts}>{tk.leerstand}</th>
              <th className={rechts}>
                <Begriff k="DSCR" t={t} />
              </th>
              <th className={rechts}>
                <Begriff k="NOI" t={t} />
              </th>
              <th className={rechts}>
                <Begriff k="CashflowNachKapitaldienst" t={t}>{tk.cashflow}</Begriff>
              </th>
            </tr>
          </thead>
          <tbody>
            {jeGesellschaft.map(({ g, k, zeile }) => {
              const auffaellig = MATRIX_SPALTEN.filter((s) => zeile[s].ampel === "rot" || zeile[s].ampel === "gelb");
              const ta = t.auswertungen.ampel.spalten;
              return (
                <tr key={g.id}>
                  <td>
                    {darfGesellschaften ? (
                      <Link href={`/gesellschaften/${g.id}`} className="font-medium hover:underline">
                        {g.name}
                      </Link>
                    ) : (
                      g.name
                    )}
                  </td>
                  <td data-sortwert={zeile.punkte}>
                    {auffaellig.length === 0 ? (
                      <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                        <Punkt ampel="gruen" />
                      </span>
                    ) : (
                      <Link href={`/auswertungen?ansicht=ampel&g=${g.id}`} className="inline-flex flex-wrap items-center gap-1" title={auffaellig.map((s) => `${ta[s]}: ${tu.ampel.farbe[zeile[s].ampel as AmpelStufe]}`).join(", ")}>
                        {auffaellig.map((s) => (
                          <Punkt key={s} ampel={zeile[s].ampel as AmpelStufe} titel={ta[s]} />
                        ))}
                        <span className="sr-only">{auffaellig.map((s) => `${ta[s]}: ${tu.ampel.farbe[zeile[s].ampel as AmpelStufe]}`).join(", ")}</span>
                      </Link>
                    )}
                  </td>
                  <td className={rechts}>
                    <Kennzahl art="verkehrswert" k={k} t={t} f={f} stichtag={stichtag} ganz ausrichtung="rechts" />
                  </td>
                  <td className={rechts}>
                    <Kennzahl art="restschuld" k={k} t={t} f={f} stichtag={stichtag} ganz ausrichtung="rechts" />
                  </td>
                  <td className={rechts}>
                    <Kennzahl art="ltv" k={k} t={t} f={f} stichtag={stichtag} ausrichtung="rechts" />
                  </td>
                  <td className={rechts}>
                    <MieteZelle monat={f.betrag(k.sollMonat)} jahr={f.betrag(k.sollJahr)} />
                  </td>
                  <td className={rechts}>{gesamtMiete.isZero() ? "–" : f.prozent(k.sollJahr.dividedBy(gesamtMiete).times(100), 1)}</td>
                  <td className={rechts}>
                    <LeerstandZelle quote={f.prozent(k.leerstandQuote, 1)} nachArt={k.nachArt} t={t} f={f} />
                  </td>
                  <td className={rechts}>
                    <Kennzahl art="dscr" k={k} t={t} f={f} stichtag={stichtag} ausrichtung="rechts" />
                  </td>
                  <td className={rechts} data-sortwert={k.noi?.toFixed(2) ?? ""}>
                    <Kennzahl art="noi" k={k} t={t} f={f} stichtag={stichtag} ganz ausrichtung="rechts" />
                  </td>
                  <td className={rechts} data-sortwert={(k.cashflow ?? k.cashflowVorKosten)?.toFixed(2) ?? ""}>
                    <Kennzahl art="cashflow" k={k} t={t} f={f} stichtag={stichtag} ganz ausrichtung="rechts" />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Tabelle>
      </Karte>

      <Glossar
        begriffe={["Restschuld", "LTV", "DSCR", "ICR", "JNKM", "Kapitaldienst", "Leerstand", "BAR", "Kaufpreisfaktor", "Zinsbindung", "Covenant", "NOI", "NIY", "NOIRendite", "DebtYieldNoi", "CashflowNachKapitaldienst", "LeverageSpread", "WALT", "Durchschnittszins"]}
        t={t}
      />
    </div>
  );
}
