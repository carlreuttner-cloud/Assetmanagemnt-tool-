/**
 * Karte „Bewirtschaftungskosten“ auf der Hausseite: erfasste Jahreswerte je Kostenart mit Quelle
 * (Ausgangsdaten des NOI), maßgebliches Jahr, Erfassen und Löschen.
 */
import { Bearbeitbar } from "@/components/bearbeitbar";
import { Formular } from "@/components/formular";
import { Auswahl, Feld, Felder, Karte, Leer, Marke, Tabelle, rechts } from "@/components/ui";
import { fuelle, type Texte } from "@/i18n";
import type { Kontext } from "@/lib/auth/kontext";
import { BEWIRTSCHAFTUNG_ARTEN, kostenJahr } from "@/lib/bewirtschaftung";
import { ladeWertquellen } from "@/lib/daten/bearbeiten";
import { isoDatum, type IsoDatum } from "@/lib/datum";
import type { Formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { bewirtschaftungLoeschen, bewirtschaftungSpeichern } from "../aktionen";

export async function BewirtschaftungKarte({ kontext, hausId, t, f, stichtag, darf }: { kontext: Kontext; hausId: string; t: Texte; f: Formatierer; stichtag: IsoDatum; darf: boolean }) {
  const te = t.ertrag;
  const liste = await kontext.db.bewirtschaftungskosten.findMany({ where: { hausId }, orderBy: [{ jahr: "desc" }, { art: "asc" }] });
  const quellen = await ladeWertquellen(
    kontext,
    "Bewirtschaftungskosten",
    liste.map((e) => e.id),
  );
  const eintraege = liste.map((e) => ({ jahr: e.jahr, art: e.art, betrag: dezimal(e.betrag), quelle: e.quelle, stichtag: isoDatum(e.stichtag) }));
  const kj = kostenJahr(eintraege, stichtag);
  const jahre = [...new Set(liste.map((e) => e.jahr))];
  const summeJahr = (j: number) => eintraege.filter((e) => e.jahr === j).reduce((s, e) => s.plus(e.betrag), dezimal(0));
  const vollstaendig = (j: number) => BEWIRTSCHAFTUNG_ARTEN.every((a) => liste.some((e) => e.jahr === j && e.art === a));
  const b = (id: string) => ({ tabelle: "Bewirtschaftungskosten" as const, id, darf, quellen, t, f });
  return (
    <Karte
      titel={<span id="bewirtschaftung">{te.kostenTitel}</span>}
      aktionen={
        <span className="text-sm text-slate-600" data-kosten-jahr>
          {kj.vollstaendig && kj.jahr !== null ? fuelle(te.massgeblich, { jahr: kj.jahr }) : te.keinJahr}
        </span>
      }
    >
      <p className="mb-3 text-sm text-slate-600">{te.kostenBeschreibung}</p>
      {liste.length === 0 ? (
        <Leer>{te.keine}</Leer>
      ) : (
        <Tabelle>
          <thead>
            <tr>
              <th>{te.jahr}</th>
              <th>{te.art}</th>
              <th className={rechts}>{te.betrag}</th>
              <th>{te.quelle}</th>
              <th>{te.stichtag}</th>
              {darf && <th />}
            </tr>
          </thead>
          <tbody>
            {liste.map((e) => (
              <tr key={e.id}>
                <td data-sortwert={e.jahr}>
                  {e.jahr} {kj.jahr === e.jahr && kj.vollstaendig ? <Marke ton="gut">NOI</Marke> : null}
                </td>
                <td title={te.artenLang[e.art]}>{te.arten[e.art]}</td>
                <td className={rechts}>
                  <Bearbeitbar {...b(e.id)} feld="betrag" wert={e.betrag} anzeige={f.betrag(e.betrag)} rechts />
                </td>
                <td>
                  <Bearbeitbar {...b(e.id)} feld="quelle" wert={e.quelle} anzeige={e.quelle ?? ""} />
                </td>
                <td>
                  <Bearbeitbar {...b(e.id)} feld="stichtag" wert={e.stichtag} anzeige={f.datum(e.stichtag)} />
                </td>
                {darf && (
                  <td className="text-right">
                    <Formular aktion={bewirtschaftungLoeschen.bind(null, e.id)} absenden={t.allgemein.loeschen} bestaetigen={t.allgemein.loeschenBestaetigen} inline />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </Tabelle>
      )}
      {jahre.length > 0 && (
        <ul className="mt-3 space-y-0.5 text-sm text-slate-600">
          {jahre.map((j) => (
            <li key={j}>
              {te.summe} {j}: <span className="tabular-nums">{f.betrag(summeJahr(j))}</span>{" "}
              {vollstaendig(j) ? (
                <Marke ton="gut">{te.vollstaendig}</Marke>
              ) : (
                <Marke ton="warnung">
                  {te.unvollstaendig}: {BEWIRTSCHAFTUNG_ARTEN.filter((a) => !liste.some((e) => e.jahr === j && e.art === a)).map((a) => te.arten[a]).join(", ")} {te.fehlt}
                </Marke>
              )}
            </li>
          ))}
        </ul>
      )}
      {darf && (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-medium text-slate-700">{te.erfassen}</summary>
          <div className="mt-3">
            <Formular aktion={bewirtschaftungSpeichern.bind(null, hausId)} absenden={t.allgemein.speichern} zuruecksetzen>
              <Felder>
                <Feld name="jahr" label={te.jahr} inputMode="numeric" wert={String(Number(stichtag.slice(0, 4)) - 1)} pflicht />
                <Auswahl name="art" label={te.art} optionen={BEWIRTSCHAFTUNG_ARTEN.map((a) => ({ wert: a, text: te.arten[a] }))} pflicht />
                <Feld name="betrag" label={te.betrag} inputMode="decimal" pflicht />
                <Feld name="quelle" label={te.quelle} platzhalter={te.quelleBeispiel} />
                <Feld name="stichtag" label={te.stichtag} typ="date" />
              </Felder>
              <p className="text-xs text-slate-500">{te.erfassenHinweis}</p>
            </Formular>
          </div>
        </details>
      )}
    </Karte>
  );
}
