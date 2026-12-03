import Link from "next/link";
import { Formular } from "@/components/formular";
import { Karte, Leer, Marke } from "@/components/ui";
import { fuelle, type Texte } from "@/i18n";
import type { Formatierer } from "@/lib/format";
import type { ladeVertragsangaben } from "@/lib/daten/vertragsauslese";
import { feldDefinition, type FeldTyp, type VertragsArt } from "@/lib/vertragsauslese";
import { vertragAuslesen } from "@/app/(app)/vertragsauslese/aktionen";

/** Wert einer Vertragsangabe für die Anzeige; Mieten zusätzlich als Jahresnettokaltmiete. */
export function angabeText(typ: FeldTyp, feld: string, wert: string | null, f: Formatierer, t: Texte): string {
  if (wert === null || wert === "") return "–";
  if (typ === "datum") return f.datum(wert);
  if (typ === "prozent") return f.prozent(wert, 3);
  if (typ === "zahl") return f.zahl(wert, feld === "anpassungsfaktor" ? 4 : 0);
  if (typ === "betrag") return feld === "anfangsmiete" ? `${f.betrag(wert)} (${t.allgemein.jahr} ${f.jahresmiete(wert)})` : f.betrag(wert);
  return wert;
}

/** Karte „Vertragsangaben laut Vertrag“ auf Mietverhältnis- und Kreditseite, „Werte aus dem Gutachten“ beim Gutachten. */
export function VertragsangabenKarte({
  art,
  zielId,
  daten,
  auslesen,
  t,
  f,
}: {
  art: VertragsArt;
  zielId: string;
  daten: Awaited<ReturnType<typeof ladeVertragsangaben>>;
  auslesen: boolean;
  t: Texte;
  f: Formatierer;
}) {
  const tv = t.vertragsauslese;
  const mitText = daten.dokumente.filter((d) => d.mitText);
  return (
    <Karte titel={<span id="vertragsangaben">{art === "GUTACHTEN" ? tv.karteGutachten : art === "VERSICHERUNG" ? tv.karteVersicherung : tv.karte}</span>}>
      <p className="mb-3 text-xs text-slate-500">{art === "GUTACHTEN" ? tv.karteGutachtenHinweis : art === "VERSICHERUNG" ? tv.karteVersicherungHinweis : tv.karteHinweis}</p>
      {daten.angaben.length === 0 ? (
        <Leer>{tv.keineAngaben}</Leer>
      ) : (
        <dl className="space-y-3 text-sm" data-vertragsangaben>
          {daten.angaben.map((a) => {
            const def = feldDefinition(art, a.feld);
            return (
              <div key={a.id}>
                <dt className="text-slate-500">{tv.felder[a.feld as keyof typeof tv.felder] ?? a.feld}</dt>
                <dd className="mt-0.5 font-medium">{angabeText(def?.typ ?? "text", a.feld, a.wert, f, t)}</dd>
                <dd className="text-xs text-slate-500">
                  <details>
                    <summary className="cursor-pointer">
                      {fuelle(tv.quelle, { titel: a.dokument?.titel ?? "–", seite: a.seite ?? "–", wer: a.bestaetigtVon?.name ?? "–", datum: f.datum(a.bestaetigtAm.toISOString().slice(0, 10)) })}
                    </summary>
                    {a.zitat && <blockquote className="mt-1 border-l-2 border-slate-200 pl-2 italic">„{a.zitat}“</blockquote>}
                  </details>
                </dd>
              </div>
            );
          })}
        </dl>
      )}

      {auslesen && (
        <div className="mt-5 border-t border-slate-100 pt-4">
          {daten.dokumente.length === 0 ? (
            <p className="text-xs text-slate-500">{tv.keinDokument}</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {daten.dokumente.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 break-words">
                    {d.titel}
                    {d.kategorie && <span className="text-xs text-slate-500"> · {d.kategorie}</span>}
                    <span className="text-xs text-slate-500"> · {d.mitText ? fuelle(tv.seiten, { anzahl: d.seitenAnzahl ?? "–" }) : tv.ohneText}</span>
                  </span>
                  {d.mitText && (
                    <Formular aktion={vertragAuslesen} absenden={tv.auslesen} art="sekundaer" className="" laeuftText={t.vertragsauslese.laeuft}>
                      <input type="hidden" name="art" value={art} />
                      <input type="hidden" name="zielId" value={zielId} />
                      <input type="hidden" name="dokumentId" value={d.id} />
                    </Formular>
                  )}
                </li>
              ))}
            </ul>
          )}
          {mitText.length > 0 && <p className="mt-2 text-xs text-slate-500">{tv.auslesenHinweis}</p>}
        </div>
      )}

      {daten.laeufe.length > 0 && (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-medium text-slate-700">{tv.laeufe}</summary>
          <ul className="mt-2 space-y-1 text-sm">
            {daten.laeufe.map((l) => (
              <li key={l.id}>
                <Link href={`/vertragsauslese/${l.id}`} className="hover:underline">
                  {fuelle(tv.lauf, { datum: f.datumZeit(l.erstelltAm) })}
                </Link>{" "}
                <span className="text-xs text-slate-500">
                  {l.dokument.titel} · {l.modell}
                </span>{" "}
                {l.status === "FEHLER" ? <Marke ton="schlecht">{t.ki.stati.FEHLER}</Marke> : l._count.angaben > 0 && <Marke ton="gut">{`${l._count.angaben} ${tv.uebernommen}`}</Marke>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </Karte>
  );
}
