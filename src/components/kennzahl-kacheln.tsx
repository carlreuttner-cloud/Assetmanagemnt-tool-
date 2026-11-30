/**
 * Standard-Kacheln für Gesellschaft, Haus und Portfolio: jeder Wert mit Herleitung,
 * Abkürzungen erklärt, fehlende Werte als „unbekannt“.
 */
import type { ReactNode } from "react";
import type { Texte } from "@/i18n";
import type { UeberschreibBezug, UeberschreibKennzahl } from "@/lib/bearbeiten";
import type { Ueberschreibungen } from "@/lib/daten/bearbeiten";
import { Ueberschreibbar } from "./bearbeitbar";
import type { Formatierer } from "@/lib/format";
import type { Kennzahlen } from "@/lib/kennzahlen";
import { Begriff, Kennzahl } from "./herleitung";
import type { ZahlNotizen } from "./notiz-symbol";
import { Kachel, Kacheln } from "./ui";
import { LeerstandKreis } from "./nutzungsart";

export function KennzahlKacheln({
  k,
  t,
  f,
  stichtag,
  mitEinheiten = true,
  ueberschreiben,
  notizen,
}: {
  /** Notiz-Symbole neben den Zahlen (siehe `Kennzahl`) */
  notizen?: ZahlNotizen;
  k: Kennzahlen;
  t: Texte;
  f: Formatierer;
  stichtag: string;
  mitEinheiten?: boolean;
  /** Bearbeiten-Modus: LTV, Leerstand, DSCR und ICR bewusst überschreibbar (Grundregel 3) */
  ueberschreiben?: { bezug: UeberschreibBezug; bezugId: string; ueberschreibungen: Ueberschreibungen; darf: boolean; angaben?: ReactNode };
}) {
  const tk = t.kennzahlen;
  const p = { k, t, f, stichtag, notizen };
  const wert = (kennzahl: UeberschreibKennzahl, label: string, berechnet: ReactNode) =>
    ueberschreiben ? <Ueberschreibbar {...ueberschreiben} kennzahl={kennzahl} label={label} berechnet={berechnet} t={t} f={f} /> : berechnet;
  return (
    <Kacheln>
      <Kachel
        titel={tk.verkehrswert}
        wert={<Kennzahl art="verkehrswert" {...p} ganz />}
        unter={mitEinheiten ? `${k.haeuser} ${tk.haeuser}, ${k.einheiten} ${tk.einheiten}` : undefined}
      />
      <Kachel
        titel={<Begriff k="Restschuld" t={t}>{tk.restschuld}</Begriff>}
        wert={<Kennzahl art="restschuld" {...p} ganz />}
        unter={
          <>
            <Begriff k="LTV" t={t} /> {wert("ltv", "LTV", <Kennzahl art="ltv" {...p} />)}
          </>
        }
      />
      <Kachel
        titel={tk.sollMieteMonat}
        wert={<Kennzahl art="sollMonat" {...p} />}
        unter={
          <>
            {tk.sollMieteJahr} (<Begriff k="JNKM" t={t} />): <Kennzahl art="sollJahr" {...p} />
          </>
        }
      />
      <Kachel
        titel={tk.istMieteMonat}
        wert={<Kennzahl art="istMonat" {...p} />}
        unter={
          <>
            {tk.istMieteJahr}: <Kennzahl art="istJahr" {...p} />
          </>
        }
      />
      <Kachel
        titel={<Begriff k="Leerstand" t={t}>{tk.leerstandFlaeche}</Begriff>}
        wert={wert("leerstand", tk.leerstandFlaeche, <Kennzahl art="leerstand" {...p} />)}
        unter={
          <>
            {tk.erwartetLeer}: <Kennzahl art="erwartetLeerMonat" {...p} /> / {f.betrag(k.erwartetLeerJahr)}
            <div className="mt-2">
              <LeerstandKreis nachArt={k.nachArt} t={t} f={f} groesse={64} legende />
            </div>
          </>
        }
      />
      <Kachel
        titel={<Begriff k="Kapitaldienst" t={t}>{tk.kapitaldienstJahr}</Begriff>}
        wert={<Kennzahl art="kapitaldienst" {...p} ganz />}
        unter={
          <>
            {tk.zinsenJahr}: <Kennzahl art="zinsen" {...p} ganz />
          </>
        }
      />
      <Kachel
        titel={
          <>
            <Begriff k="DSCR" t={t} /> / <Begriff k="ICR" t={t} />
          </>
        }
        wert={wert("dscr", "DSCR", <Kennzahl art="dscr" {...p} />)}
        unter={
          <>
            <Begriff k="ICR" t={t} /> {wert("icr", "ICR", <Kennzahl art="icr" {...p} />)}
          </>
        }
      />
      <Kachel
        titel={<Begriff k="BAR" t={t}>{tk.bruttoanfangsrendite}</Begriff>}
        wert={<Kennzahl art="bruttoanfangsrendite" {...p} />}
        unter={
          <>
            <Begriff k="Kaufpreisfaktor" t={t}>{tk.kaufpreisfaktor}</Begriff>: <Kennzahl art="kaufpreisfaktor" {...p} />
          </>
        }
      />
    </Kacheln>
  );
}
