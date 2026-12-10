/**
 * Notizen und Kommentare an Gesellschaft, Haus, Kredit, Mieter, Dokument und an einzelnen Zahlen.
 * Server-Komponenten; Regeln in src/lib/notizen.ts, Abfragen in src/lib/daten/notizen.ts.
 */
import Link from "next/link";
import { notizAnlegen, notizErledigenFormular, notizFuerBerichteFormular, notizLoeschenFormular } from "@/app/(app)/notizen/aktionen";
import { fuelle, type Texte } from "@/i18n";
import type { Kontext } from "@/lib/auth/kontext";
import { heute } from "@/lib/datum";
import { ladeNotizAuswahl, ladeNotizen, type NotizZeile } from "@/lib/daten/notizen";
import type { Formatierer } from "@/lib/format";
import { NOTIZ_ZAHLEN, istNotizZahl, type NotizArt } from "@/lib/notizen";

export { NotizSymbol, zaehleJeZahl, type ZahlNotizen } from "./notiz-symbol";
import { Formular } from "./formular";
import { Ankreuzfeld, Auswahl, Feld, Felder, Karte, Leer, Marke, Textfeld } from "./ui";

export type NotizAuswahl = NonNullable<Awaited<ReturnType<typeof ladeNotizAuswahl>>>;

/** Eine Notiz als Eintrag (Text, Verfasser, Datum, Fälligkeit, Sichtbarkeit, Aktionen). */
export function NotizEintrag({ n, kontext, t, f, mitObjekt = false }: { n: NotizZeile; kontext: Kontext; t: Texte; f: Formatierer; mitObjekt?: boolean }) {
  const tn = t.notizen;
  const intern = kontext.rolle === "ADMIN" || kontext.rolle === "MITARBEITER";
  const schreiben = intern && !kontext.rechte.nurLesen;
  const eigene = kontext.rolle === "ADMIN" || n.autorId === kontext.benutzer.id;
  const offen = n.faelligAm && !n.erledigtAm && n.aufgabe?.status !== "ERLEDIGT";
  const ueberfaellig = offen && n.faelligAm! < heute();
  return (
    <li className="border-b border-slate-100 py-3 last:border-0" data-notiz={n.id} id={`notiz-${n.id}`}>
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <span className="font-medium text-slate-700">{n.autor}</span>
        <span>{f.datumZeit(n.erstelltAm)}</span>
        {mitObjekt && n.art && (
          <span>
            {tn.arten[n.art]}: {n.href ? <Link href={n.href} className="text-slate-700 hover:underline">{n.objekt}</Link> : n.objekt}
          </span>
        )}
        {n.zahl && istNotizZahl(n.zahl) && <Marke>{fuelle(tn.zurZahl, { zahl: tn.zahlen[n.zahl] })}</Marke>}
        {intern && (n.sichtbarkeit === "INTERN" ? <Marke>{tn.intern}</Marke> : <Marke ton="warnung">{fuelle(tn.fuerGruppen, { gruppen: n.gruppen.join(", ") })}</Marke>)}
        {n.fuerBerichte && <Marke ton="gut">{tn.fuerBerichte}</Marke>}
        {n.erwaehnt && <Marke ton={n.erwaehnt.id === kontext.benutzer.id ? "warnung" : "neutral"}>@{n.erwaehnt.name}</Marke>}
        {n.faelligAm && (
          <Marke ton={offen ? (ueberfaellig ? "schlecht" : "warnung") : "gut"}>
            {fuelle(offen ? tn.faelligBis : tn.faelligErledigt, { datum: f.datum(n.faelligAm) })}
          </Marke>
        )}
        {n.aufgabe && (
          <Link href="/aufgaben" className="text-amber-700 hover:underline">
            {n.aufgabe.status === "ERLEDIGT" ? tn.aufgabeErledigt : tn.aufgabeOffen}
          </Link>
        )}
      </div>
      <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{n.text}</p>
      {schreiben && (
        <div className="mt-1 flex flex-wrap gap-3">
          {offen && !n.aufgabe && (eigene || n.erwaehnt?.id === kontext.benutzer.id) && (
            <Formular aktion={notizErledigenFormular} absenden={tn.erledigen} inline>
              <input type="hidden" name="id" value={n.id} />
            </Formular>
          )}
          {eigene && (n.fuerBerichte || n.art === "gesellschaft" || n.art === "haus" || n.art === "kredit") && (
            <Formular aktion={notizFuerBerichteFormular} absenden={n.fuerBerichte ? tn.fuerBerichteEntfernen : tn.fuerBerichteMarkieren} inline>
              <input type="hidden" name="id" value={n.id} />
              <input type="hidden" name="an" value={n.fuerBerichte ? "0" : "1"} />
            </Formular>
          )}
          {eigene && (
            <Formular aktion={notizLoeschenFormular} absenden={tn.loeschen} inline bestaetigen={tn.loeschenFrage}>
              <input type="hidden" name="id" value={n.id} />
            </Formular>
          )}
        </div>
      )}
    </li>
  );
}

/** Formular „Neue Notiz“ (nur für interne Benutzer mit Schreibrecht sichtbar). */
export function NotizFormular({ art, id, zahl, auswahl, t }: { art: NotizArt; id: string; zahl?: string; auswahl: NotizAuswahl; t: Texte }) {
  const tn = t.notizen;
  return (
    <Formular aktion={notizAnlegen} absenden={tn.speichern} zuruecksetzen>
      <input type="hidden" name="art" value={art} />
      <input type="hidden" name="objektId" value={id} />
      <Felder>
        <Textfeld name="text" label={tn.text} zeilen={3} />
        <Auswahl name="zahl" label={tn.zahl} optionen={NOTIZ_ZAHLEN.map((z) => ({ wert: z, text: tn.zahlen[z] }))} wert={zahl} leerText={tn.keineZahl} hinweis={tn.zahlHinweis} />
        <Feld name="faelligAm" label={tn.faelligAm} typ="date" hinweis={tn.faelligHinweis} />
        <Auswahl name="erwaehntId" label={tn.erwaehnen} optionen={auswahl.personen.map((p) => ({ wert: p.id, text: p.name }))} leerText={tn.niemand} hinweis={tn.erwaehnenHinweis} />
        <div className="space-y-2 pt-6">
          <Ankreuzfeld name="alsAufgabe" label={tn.alsAufgabe} />
          <p className="text-xs text-slate-500">{tn.alsAufgabeHinweis}</p>
          {(art === "gesellschaft" || art === "haus" || art === "kredit") && (
            <>
              <Ankreuzfeld name="fuerBerichte" label={tn.fuerBerichteFeld} />
              <p className="text-xs text-slate-500">{tn.fuerBerichteHinweis}</p>
            </>
          )}
        </div>
        <fieldset className="text-sm sm:col-span-2">
          <legend className="font-medium text-slate-700">{tn.sichtbarkeit}</legend>
          <label className="mt-1 flex items-center gap-2">
            <input type="radio" name="sichtbarkeit" value="INTERN" defaultChecked /> {tn.internLang}
          </label>
          <label className="mt-1 flex items-center gap-2">
            <input type="radio" name="sichtbarkeit" value="GRUPPEN" /> {tn.gruppenLang}
          </label>
          {auswahl.gruppen.length > 0 && (
            <div className="mt-1 ml-6 flex flex-wrap gap-x-4 gap-y-1" data-notiz-gruppen>
              {auswahl.gruppen.map((g) => (
                <label key={g.id} className="flex items-center gap-1.5 text-slate-700">
                  <input type="checkbox" name="gruppe" value={g.id} className="h-4 w-4 rounded border-slate-300" /> {g.name}
                </label>
              ))}
            </div>
          )}
          <p className="mt-1 text-xs text-slate-500">{tn.sichtbarkeitHinweis}</p>
        </fieldset>
      </Felder>
    </Formular>
  );
}

/**
 * Karte „Notizen“ für eine Detailseite. Zeigt die für den Benutzer sichtbaren Notizen am Objekt;
 * ohne Notizen und ohne Schreibrecht erscheint nichts. `vorgeladen` spart die zweite Abfrage,
 * wenn die Seite die Notizen schon für die Symbole geladen hat.
 */
export async function NotizenKarte({ kontext, t, f, art, id, vorgeladen, gesellschaftId }: { kontext: Kontext; t: Texte; f: Formatierer; art: NotizArt; id: string; vorgeladen?: NotizZeile[]; gesellschaftId?: string | null }) {
  const tn = t.notizen;
  const [notizen, auswahl] = await Promise.all([vorgeladen ?? ladeNotizen(kontext, { bezug: { art, id } }), ladeNotizAuswahl(kontext)]);
  if (notizen.length === 0 && !auswahl) return null;
  return (
    <Karte
      titel={<span id="notizen">{tn.titel}{notizen.length > 0 ? ` (${notizen.length})` : ""}</span>}
      aktionen={
        gesellschaftId ? (
          <Link href={`/notizen?g=${gesellschaftId}`} className="text-sm text-slate-600 hover:underline print:hidden">
            {tn.alleDerGesellschaft}
          </Link>
        ) : undefined
      }
    >
      {notizen.length === 0 ? <Leer>{tn.keine}</Leer> : <ul data-notizen>{notizen.map((n) => <NotizEintrag key={n.id} n={n} kontext={kontext} t={t} f={f} mitObjekt={n.art !== art} />)}</ul>}
      {auswahl && (
        <details className="mt-3 print:hidden" data-notiz-neu>
          <summary className="cursor-pointer text-sm font-medium text-slate-700">{tn.neu}</summary>
          <div className="mt-3 max-w-3xl">
            <NotizFormular art={art} id={id} auswahl={auswahl} t={t} />
          </div>
        </details>
      )}
    </Karte>
  );
}
