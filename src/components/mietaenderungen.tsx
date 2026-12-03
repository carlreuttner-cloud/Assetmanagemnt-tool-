/**
 * Anzeige der Mietänderungen (src/lib/mietaenderung.ts): „Letzte Mietänderung“, Hinweis auf eine laufende
 * befristete Minderung und der Verlauf je Mietverhältnis mit Bestätigen/Korrigieren der Art per Klick.
 */
import { mietaenderungEntscheiden } from "@/app/(app)/mieter/aktionen";
import { fuelle, type Texte } from "@/i18n";
import type { IsoDatum } from "@/lib/datum";
import type { Formatierer } from "@/lib/format";
import { laufendeMinderung, letzteMietaenderung, MIETAENDERUNG_ARTEN, MINDERUNG_GRUENDE, type Mietaenderung, type Minderung } from "@/lib/mietaenderung";
import { Formular } from "./formular";
import { MitHerleitung } from "./herleitung";
import { Auswahl, Feld, Felder, Leer, Marke, MieteZelle, Tabelle, rechts } from "./ui";

export const artText = (c: Pick<Mietaenderung, "art">, t: Texte) => (c.art ? t.mietaenderungen.arten[c.art] : t.mietaenderungen.pruefen);

/** Quelle einer Änderung: Liste mit dem neuen Wert und die vorherige Liste. */
function quelleText(c: Mietaenderung, t: Texte, f: Formatierer) {
  const tm = t.mietaenderungen;
  const neu = fuelle(tm.quelleListe, { quelle: c.quelle, datum: c.art === "MIETERWECHSEL" ? tm.mietbeginn : f.datum(c.datum) });
  if (!c.vorherStichtag || !c.vorherQuelle) return neu;
  const vorher = fuelle(c.art === "MIETERWECHSEL" ? tm.quelleWechsel : tm.quelleVorher, { quelle: c.vorherQuelle, datum: f.datum(c.vorherStichtag) });
  return `${neu}; ${vorher}`;
}

/** „Letzte Mietänderung: [Datum], von X € auf Y €, Art: …“ mit Herleitung. */
export function LetzteMietaenderung({ liste, stichtag, beginn, hatListen, t, f }: { liste: Mietaenderung[]; stichtag: IsoDatum; beginn: IsoDatum; hatListen: boolean; t: Texte; f: Formatierer }) {
  const tm = t.mietaenderungen;
  const c = letzteMietaenderung(liste, stichtag);
  return (
    <div className="text-sm" data-letzte-mietaenderung>
      <span className="font-medium text-slate-700">{tm.letzte}: </span>
      {c ? (
        <MitHerleitung
          wert={fuelle(tm.letzteText, { datum: c.art === "MIETERWECHSEL" ? f.datum(c.datum) : f.datum(c.datum), von: f.betrag(c.von), auf: f.betrag(c.auf), art: artText(c, t) })}
          herleitung={{
            berechnung: fuelle(tm.letzteHerleitung, { quelle: c.quelle, vorher: c.vorherStichtag ? `${c.vorherQuelle ?? ""} (${f.datum(c.vorherStichtag)})` : "–" }),
            werte: [
              [tm.spalten.von, `${f.betrag(c.von)} (${t.allgemein.jahr} ${f.jahresmiete(c.von)})`],
              [tm.spalten.auf, `${f.betrag(c.auf)} (${t.allgemein.jahr} ${f.jahresmiete(c.auf)})`],
              [tm.art, c.herkunft === "entschieden" && c.entscheidung ? fuelle(tm.entschieden, { art: artText(c, t), durch: c.entscheidung.durch, am: f.datumZeit(c.entscheidung.am) }) : `${artText(c, t)} (${tm.vorschlag})`],
            ],
            quelle: quelleText(c, t, f),
            stichtag: f.datum(c.datum),
          }}
          t={t}
        />
      ) : (
        <span className="text-slate-600">{hatListen ? fuelle(tm.letzteKeine, { datum: f.datum(beginn) }) : tm.letzteKeineListe}</span>
      )}
      {c?.herkunft === "vorschlag" && (
        <span className="ml-2">
          <Marke>{tm.vorschlag}</Marke>
        </span>
      )}
    </div>
  );
}

/** Marke „Minderung läuft bis …“ (bzw. Ende unbekannt / abgelaufen). */
export function MinderungMarke({ m, t, f, mitMiete = false }: { m: Minderung & { abgelaufen: boolean }; t: Texte; f: Formatierer; mitMiete?: boolean }) {
  const tm = t.mietaenderungen;
  const text = m.abgelaufen ? fuelle(tm.minderungAbgelaufen, { bis: f.datum(m.bis) }) : m.bis ? fuelle(tm.minderungLaeuft, { bis: f.datum(m.bis) }) : tm.minderungLaeuftOffen;
  const titel = [m.grund ? tm.gruende[m.grund] : null, fuelle(tm.vertraglich, { miete: f.betrag(m.vertraglicheMiete) }), fuelle(tm.gemindertAuf, { miete: f.betrag(m.geminderteMiete) }), m.notiz].filter(Boolean).join(" · ");
  return (
    <span title={titel} data-minderung>
      <Marke ton="warnung">{text}</Marke>
      {mitMiete && <span className="ml-1 text-xs text-slate-600">{fuelle(tm.vertraglichKurz, { miete: f.betrag(m.vertraglicheMiete) })}</span>}
    </span>
  );
}

/** Kurzhinweise für Listen: laufende Minderung oder ungeklärter Rückgang. */
export function MietaenderungHinweis({ liste, stichtag, t, f }: { liste: Mietaenderung[] | undefined; stichtag: IsoDatum; t: Texte; f: Formatierer }) {
  if (!liste) return null;
  const m = laufendeMinderung(liste, stichtag);
  const pruefen = liste.some((c) => c.art === null && c.datum <= stichtag);
  if (!m && !pruefen) return null;
  return (
    <div className="mt-0.5 flex flex-col items-end gap-0.5 font-normal" data-teil>
      {m && <MinderungMarke m={m} t={t} f={f} />}
      {pruefen && (
        <span title={t.mietaenderungen.pruefenHinweis} data-rueckgang-pruefen>
          <Marke ton="schlecht">{t.mietaenderungen.pruefen}</Marke>
        </span>
      )}
    </div>
  );
}

function Entscheiden({ id, c, t }: { id: string; c: Mietaenderung; t: Texte }) {
  const tm = t.mietaenderungen;
  const aktion = mietaenderungEntscheiden.bind(null, id);
  const d = c.entscheidung;
  return (
    <div className="flex min-w-[12rem] flex-col items-start gap-1 text-xs">
      {c.herkunft === "vorschlag" && c.art && (
        <Formular aktion={aktion} absenden={tm.bestaetigen} inline art="sekundaer">
          <input type="hidden" name="datum" value={c.datum} />
          <input type="hidden" name="art" value={c.art} />
        </Formular>
      )}
      <details data-korrigieren>
        <summary className="cursor-pointer text-teal-700 hover:underline">{c.art === null ? tm.festlegen : tm.korrigieren}</summary>
        <div className="mt-2 w-80 max-w-[85vw]">
          <Formular aktion={aktion} absenden={t.allgemein.speichern}>
            <input type="hidden" name="datum" value={c.datum} />
            <Felder>
              <Auswahl name="art" label={tm.art} pflicht wert={d?.art ?? c.art ?? undefined} optionen={MIETAENDERUNG_ARTEN.map((a) => ({ wert: a, text: tm.arten[a] }))} />
              <Auswahl name="grund" label={tm.grund} wert={d?.grund ?? undefined} leerText="–" optionen={MINDERUNG_GRUENDE.map((g) => ({ wert: g, text: tm.gruende[g] }))} />
              <Feld name="von" label={tm.von} typ="date" wert={d?.von ?? c.minderung?.von ?? c.datum} />
              <Feld name="bis" label={tm.bis} typ="date" wert={d?.bis ?? undefined} hinweis={tm.bisHinweis} />
              <Feld name="notiz" label={tm.notiz} wert={d?.notiz ?? undefined} breit />
            </Felder>
          </Formular>
        </div>
      </details>
      {d && (
        <Formular aktion={aktion} absenden={tm.zuruecksetzen} inline art="sekundaer">
          <input type="hidden" name="datum" value={c.datum} />
          <input type="hidden" name="aktion" value="zuruecksetzen" />
        </Formular>
      )}
    </div>
  );
}

/** Verlauf je Mietverhältnis: alle Mietänderungen mit Art, Betrag, Zeitraum und Quelle. */
export function MietaenderungenTabelle({ id, liste, hatListen, schreiben, t, f }: { id: string; liste: Mietaenderung[]; hatListen: boolean; schreiben: boolean; t: Texte; f: Formatierer }) {
  const tm = t.mietaenderungen;
  if (liste.length === 0) return <Leer>{hatListen ? tm.keine : tm.keineListen}</Leer>;
  return (
    <Tabelle>
      <thead>
        <tr>
          <th>{tm.spalten.datum}</th>
          <th>{tm.spalten.art}</th>
          <th className={rechts}>{tm.spalten.von}</th>
          <th className={rechts}>{tm.spalten.auf}</th>
          <th className={rechts}>{tm.spalten.differenz}</th>
          <th>{tm.spalten.zeitraum}</th>
          <th>{tm.spalten.quelle}</th>
          {schreiben && <th>{tm.spalten.entscheidung}</th>}
        </tr>
      </thead>
      <tbody>
        {[...liste].reverse().map((c) => {
          const d = c.entscheidung;
          const prozent = c.von.isZero() ? null : c.differenz.dividedBy(c.von).times(100);
          const m = c.minderung;
          return (
            <tr key={c.datum} data-mietaenderung={c.art ?? "pruefen"}>
              <td className="tabular-nums" data-sortwert={c.datum}>
                {f.datum(c.datum)}
                {c.vorherStichtag && c.art !== "MIETERWECHSEL" && <div className="text-xs text-slate-500">{`${f.datum(c.vorherStichtag)} → ${f.datum(c.datum)}`}</div>}
              </td>
              <td>
                <Marke ton={c.art === null ? "schlecht" : c.art === "BEFRISTETE_MINDERUNG" || c.art === "MINDERUNG_ENDE" ? "warnung" : "neutral"}>{artText(c, t)}</Marke>
                <div className="mt-0.5 text-xs text-slate-500">
                  {c.herkunft === "entschieden" && d ? fuelle(tm.entschieden, { art: tm.bestaetigt, durch: d.durch, am: f.datumZeit(d.am) }) : c.herkunft === "vorschlag" ? tm.vorschlag : tm.pruefenHinweis}
                </div>
                {d && c.vorschlag && c.vorschlag !== d.art && <div className="text-xs text-slate-500">{fuelle(tm.vorschlagWar, { art: tm.arten[c.vorschlag] })}</div>}
                {d?.notiz && <div className="max-w-xs text-xs text-slate-600">{d.notiz}</div>}
              </td>
              <td className={rechts} data-sortwert={c.von.toString()}>
                <MieteZelle monat={f.betrag(c.von)} jahr={f.jahresmiete(c.von)} />
              </td>
              <td className={rechts} data-sortwert={c.auf.toString()}>
                <MieteZelle monat={f.betrag(c.auf)} jahr={f.jahresmiete(c.auf)} />
              </td>
              <td className={`${rechts} ${c.differenz.isNegative() ? "text-red-700" : ""}`} data-sortwert={c.differenz.toString()}>
                {`${c.differenz.isNegative() ? "" : "+"}${f.betrag(c.differenz)}`}
                {prozent && <div className="text-xs">{`${prozent.isNegative() ? "" : "+"}${f.prozent(prozent, 1)}`}</div>}
              </td>
              <td className="text-xs">
                {m ? (
                  <>
                    {m.bis ? fuelle(tm.minderungZeitraum, { von: f.datum(m.von), bis: f.datum(m.bis) }) : fuelle(tm.minderungZeitraumOffen, { von: f.datum(m.von) })}
                    {m.grund && <div>{tm.gruende[m.grund]}</div>}
                    {m.endeLaut && m.endeLaut !== m.bis && <div className="text-slate-500">{fuelle(tm.minderungEndeLaut, { datum: f.datum(m.endeLaut) })}</div>}
                    <div className="text-slate-500">{fuelle(tm.vertraglich, { miete: f.betrag(m.vertraglicheMiete) })}</div>
                  </>
                ) : (
                  "–"
                )}
              </td>
              <td className="max-w-xs text-xs text-slate-600">{quelleText(c, t, f)}</td>
              {schreiben && (
                <td>
                  <Entscheiden id={id} c={c} t={t} />
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </Tabelle>
  );
}
