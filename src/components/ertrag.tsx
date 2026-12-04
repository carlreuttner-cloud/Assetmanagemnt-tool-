/**
 * Ertragskennzahlen (NOI, Renditen, Debt Yield, Cashflow, Leverage-Spread) und Mietauslauf (WALT,
 * Profil) für Haus, Gesellschaft und Portfolio. Server-Komponenten; gerechnet wird in src/lib/ertrag.ts
 * und src/lib/kennzahlen.ts, hier wird nur angezeigt.
 */
import type { ReactNode } from "react";
import { fuelle, type Texte } from "@/i18n";
import type { Formatierer } from "@/lib/format";
import type { Decimal } from "@/lib/geld";
import type { Kennzahlen, LueckenArt } from "@/lib/kennzahlen";
import { AUSLAUF_STUFEN, leverageSpread, type Wale } from "@/lib/ertrag";
import type { Gewichtet } from "@/lib/zinsrisiko";
import { NUTZUNGSARTEN, type Nutzungsart } from "@/lib/nutzungsart";
import { BEDEUTUNG_FARBE } from "@/lib/farben";
import { Balkendiagramm } from "./diagramme";
import { Begriff, Kennzahl, MitHerleitung, Unbekannt } from "./herleitung";
import { Kachel, Kacheln, Karte, Tabelle, rechts } from "./ui";

interface Basis {
  k: Kennzahlen;
  t: Texte;
  f: Formatierer;
  stichtag: string;
  nachtragen?: Partial<Record<LueckenArt, string>>;
  hilfeIds?: Partial<Record<LueckenArt, string>>;
}

/** Leverage-Spread mit Herleitung: NOI-Rendite − Ø-Zins in Prozentpunkten. */
export function LeverageWert({ k, zins, t, f, ausrichtung, pfeil = false }: { k: Kennzahlen; zins: Gewichtet; t: Texte; f: Formatierer; ausrichtung?: "links" | "rechts"; pfeil?: boolean }) {
  const th = t.herleitung;
  const spread = leverageSpread(k.noiRendite, zins.wert);
  const fehlt: string[] = [];
  if (k.noiRendite === null) fehlt.push(`${t.kennzahlen.noiRendite}: ${t.allgemein.unbekannt}`);
  if (zins.wert === null) fehlt.push(`${t.kennzahlen.durchschnittszins}: ${t.allgemein.unbekannt}`);
  const anzeige =
    spread === null ? (
      <Unbekannt t={t} grund={fehlt.join(", ")} />
    ) : (
      <span className={spread.isNegative() ? "text-red-700" : undefined} data-spread={spread.isNegative() ? "negativ" : "positiv"}>
        {pfeil && <span aria-hidden>{spread.isNegative() ? "↓ " : "↑ "}</span>}
        {fuelle(t.kennzahlen.prozentpunkte, { wert: `${spread.isPositive() && !spread.isZero() ? "+" : ""}${f.zahl(spread, 2)}` })}
      </span>
    );
  return (
    <MitHerleitung
      wert={anzeige}
      herleitung={{
        berechnung: th.formeln.leverageSpread,
        werte: [
          [t.kennzahlen.noiRendite, k.noiRendite === null ? t.allgemein.unbekannt : f.prozent(k.noiRendite, 2)],
          [t.kennzahlen.durchschnittszins, zins.wert === null ? t.allgemein.unbekannt : f.prozent(zins.wert, 2)],
        ],
        quelle: `${th.quellen.bewirtschaftung}; ${th.quellen.verkehrswert}; ${th.quellen.zins}`,
        fehlt: zins.fehlend > 0 ? [fuelle(th.zinsTeil, { anzahl: zins.fehlend })] : undefined,
        hinweis: spread === null ? undefined : spread.isNegative() ? t.ertrag.spreadNegativ : t.ertrag.spreadPositiv,
      }}
      t={t}
      ausrichtung={ausrichtung}
    />
  );
}

/** WALT in Jahren mit Herleitung; ohne befristete Verträge „unbekannt“ mit Grund. */
export function WaltWert({ w, t, f, stichtag, optionen = false, ausrichtung }: { w: Wale; t: Texte; f: Formatierer; stichtag: string; optionen?: boolean; ausrichtung?: "links" | "rechts" }) {
  const th = t.herleitung;
  const wert = optionen ? w.waltOptionen : w.walt;
  return (
    <MitHerleitung
      wert={wert === null ? <Unbekannt t={t} grund={w.vertraege === 0 ? t.ertrag.keineMieten : t.ertrag.keineBefristung} /> : fuelle(t.kennzahlen.jahre, { wert: f.zahl(wert, 1) })}
      herleitung={{
        berechnung: optionen ? th.formeln.waltOptionen : th.formeln.walt,
        werte: [
          [t.ertrag.vertraege, String(w.vertraege)],
          [t.kennzahlen.sollMieteJahr, f.betrag(w.sollJahr)],
          [`${t.kennzahlen.sollMieteJahr} (befristet)`, f.betrag(w.befristetJahr)],
          [t.ertrag.stufen.unbefristet, w.anteilUnbefristet === null ? t.allgemein.unbekannt : f.prozent(w.anteilUnbefristet, 1)],
          ...(w.mitOption > 0 ? [[t.kennzahlen.waltOptionen, fuelle(t.ertrag.mitOption, { anzahl: w.mitOption })] as [string, string]] : []),
        ],
        quelle: th.quellen.mietvertraege,
        stichtag: `${th.stichtagAnsicht}: ${f.datum(stichtag)}`,
        fehlt: w.mieteUnbekannt > 0 ? [fuelle(th.luecken.miete, { anzahl: w.mieteUnbekannt })] : undefined,
      }}
      t={t}
      ausrichtung={ausrichtung}
    />
  );
}

/**
 * Kacheln „Ertrag und Finanzierung“: NOI, Cashflow nach Kapitaldienst, NOI-Rendite/NIY,
 * Debt Yield (NOI und Ist-Miete), Leverage-Spread und WALT.
 */
export function ErtragKacheln({ k, t, f, stichtag, nachtragen, hilfeIds, zins, wale, mitKrediten = true, zusatz }: Basis & { zins: Gewichtet; wale: Record<Nutzungsart | "gesamt", Wale>; mitKrediten?: boolean; zusatz?: ReactNode }) {
  const p = { k, t, f, stichtag, nachtragen, hilfeIds };
  const tk = t.kennzahlen;
  const negativ = (w: Decimal | null) => (w !== null && w.isNegative() ? ("schlecht" as const) : undefined);
  const cf = k.cashflow ?? k.cashflowVorKosten;
  const gewerbe = wale.GEWERBE.vertraege > 0;
  const w = gewerbe ? wale.GEWERBE : wale.gesamt;
  return (
    <Kacheln>
      <Kachel
        titel={<Begriff k="NOI" t={t}>{tk.noi}</Begriff>}
        wert={<Kennzahl art="noi" {...p} ganz />}
        unter={
          <>
            {tk.bewirtschaftungskosten}: <Kennzahl art="bewirtschaftung" {...p} ganz />
          </>
        }
      />
      {mitKrediten && (
        <Kachel
          titel={<Begriff k="CashflowNachKapitaldienst" t={t}>{k.cashflow === null ? tk.cashflowVorKosten : tk.cashflow}</Begriff>}
          wert={<Kennzahl art="cashflow" {...p} ganz />}
          ton={negativ(cf)}
          unter={
            <>
              <Begriff k="Kapitaldienst" t={t}>{tk.kapitaldienstJahr}</Begriff>: <Kennzahl art="kapitaldienst" {...p} ganz />
            </>
          }
        />
      )}
      <Kachel
        titel={<Begriff k="NOIRendite" t={t}>{tk.noiRendite}</Begriff>}
        wert={<Kennzahl art="noiRendite" {...p} />}
        unter={
          <>
            <Begriff k="NIY" t={t}>{tk.niy}</Begriff>: <Kennzahl art="niy" {...p} />
          </>
        }
      />
      {mitKrediten && (
        <Kachel
          titel={<Begriff k="DebtYieldNoi" t={t}>{tk.debtYieldNoi}</Begriff>}
          wert={<Kennzahl art="debtYieldNoi" {...p} />}
          unter={
            <>
              <Begriff k="DebtYield" t={t}>{tk.debtYieldIst}</Begriff>: <Kennzahl art="debtYieldIst" {...p} />
            </>
          }
        />
      )}
      {mitKrediten && (
        <Kachel
          titel={<Begriff k="LeverageSpread" t={t}>{tk.leverageSpread}</Begriff>}
          wert={<LeverageWert k={k} zins={zins} t={t} f={f} pfeil />}
          unter={
            <>
              <Begriff k="Durchschnittszins" t={t}>{tk.durchschnittszins}</Begriff>: {zins.wert === null ? <Unbekannt t={t} /> : f.prozent(zins.wert, 2)}
            </>
          }
        />
      )}
      <Kachel
        titel={<Begriff k="WALT" t={t}>{gewerbe ? tk.waltGewerbe : tk.walt}</Begriff>}
        wert={<WaltWert w={w} t={t} f={f} stichtag={stichtag} />}
        unter={
          <>
            {w.profilProzent.bis12 !== null && <div>{fuelle(tk.auslauf12, { anteil: f.prozent(w.profilProzent.bis12, 1) })}</div>}
            {w.anteilUnbefristet !== null && <div>{fuelle(tk.anteilUnbefristet, { anteil: f.prozent(w.anteilUnbefristet, 1) })}</div>}
            {w.waltOptionen !== null && (
              <div>
                {tk.waltOptionen}: <WaltWert w={w} t={t} f={f} stichtag={stichtag} optionen />
              </div>
            )}
          </>
        }
      />
      {zusatz}
    </Kacheln>
  );
}

/** Balken des Mietauslaufprofils (Anteil der Soll-JNKM je Zeitraum) für eine Nutzungsart oder gesamt. */
export function MietauslaufBalken({ w, t, f }: { w: Wale; t: Texte; f: Formatierer }) {
  if (w.sollJahr.isZero()) return <p className="text-sm text-slate-500">{t.ertrag.keineMieten}</p>;
  const farbe = (s: (typeof AUSLAUF_STUFEN)[number]) => (s === "bis12" ? BEDEUTUNG_FARBE.negativ : s === "unbefristet" ? BEDEUTUNG_FARBE.variabel : BEDEUTUNG_FARBE.gut);
  return (
    <Balkendiagramm
      balken={AUSLAUF_STUFEN.map((s) => ({ name: t.ertrag.stufen[s], wert: w.profilProzent[s]!, farbe: farbe(s), zusatz: `${f.betragGanz(w.profil[s])} ${t.allgemein.jahr}` }))}
      format={(x) => f.prozent(x, 1)}
    />
  );
}

/** Karte „Mietauslaufprofil“ mit Balken (Gewerbe, sonst gesamt) und WALT je Nutzungsart. */
export function MietauslaufKarte({ wale, t, f, stichtag, id }: { wale: Record<Nutzungsart | "gesamt", Wale>; t: Texte; f: Formatierer; stichtag: string; id?: string }) {
  const te = t.ertrag;
  const arten = NUTZUNGSARTEN.filter((a) => wale[a].vertraege > 0);
  const gewerbe = wale.GEWERBE.vertraege > 0;
  return (
    <Karte titel={<span id={id}>{te.auslaufTitel}</span>}>
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <p className="mb-2 text-sm font-medium text-slate-700">
            <Begriff k="Mietauslaufprofil" t={t}>{gewerbe ? t.nutzungsarten.GEWERBE : t.allgemein.summe}</Begriff>
          </p>
          <MietauslaufBalken w={gewerbe ? wale.GEWERBE : wale.gesamt} t={t} f={f} />
        </div>
        <div>
          <Tabelle>
            <thead>
              <tr>
                <th>{te.nutzungsart}</th>
                <th className={rechts}>
                  <Begriff k="WALT" t={t} />
                </th>
                <th className={rechts}>{t.ertrag.stufen.bis12}</th>
                <th className={rechts}>{t.ertrag.stufen.unbefristet}</th>
                <th className={rechts}>{te.vertraege}</th>
              </tr>
            </thead>
            <tbody>
              {[...arten, "gesamt" as const].map((a) => (
                <tr key={a}>
                  <td>{a === "gesamt" ? t.allgemein.summe : t.nutzungsarten[a]}</td>
                  <td className={rechts} data-sortwert={wale[a].walt?.toFixed(4) ?? ""}>
                    <WaltWert w={wale[a]} t={t} f={f} stichtag={stichtag} ausrichtung="rechts" />
                  </td>
                  <td className={rechts}>{f.prozent(wale[a].profilProzent.bis12, 1)}</td>
                  <td className={rechts}>{f.prozent(wale[a].anteilUnbefristet, 1)}</td>
                  <td className={rechts}>{wale[a].vertraege}</td>
                </tr>
              ))}
            </tbody>
          </Tabelle>
        </div>
      </div>
      <p className="mt-3 text-xs text-slate-500">{te.auslaufHinweis}</p>
    </Karte>
  );
}
