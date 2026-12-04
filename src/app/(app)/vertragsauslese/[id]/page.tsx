import { istProzentKennzahl } from "@/lib/kredit";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Formular } from "@/components/formular";
import { Karte, Leer, Marke, Seitenkopf, Tabelle } from "@/components/ui";
import { angabeText } from "@/components/vertragsangaben";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { AUSLESE_BEREICH, darfAuslesen, ladeAuslese } from "@/lib/daten/vertragsauslese";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { feldDefinition, type FeldTyp } from "@/lib/vertragsauslese";
import { angabenUebernehmen, ausleseLoeschen } from "../aktionen";

/** Gleicher Wert? Zahlen als Zahl, sonst als Text. */
function gleich(typ: FeldTyp, a: string | null | undefined, b: string): boolean {
  if (a === null || a === undefined) return false;
  if (typ === "betrag" || typ === "prozent") return dezimal(a).equals(dezimal(b));
  return a.trim() === b.trim();
}

export default async function VertragsauslesePage({ params }: PageProps<"/vertragsauslese/[id]">) {
  const { id } = await params;
  const vorab = await pruefeZugriff("kiAssistent");
  const daten = await ladeAuslese(vorab, id);
  if (!daten) notFound();
  const kontext = await pruefeZugriff(AUSLESE_BEREICH[daten.ziel.art]);
  const t = texte(kontext.mandant.sprache);
  const tv = t.vertragsauslese;
  const f = formatierer(kontext.mandant);
  const { auslese, vertrag, dokument, uebernommen } = daten;
  const e = auslese.ergebnis;
  const schreiben = darfAuslesen(kontext, daten.ziel.art);
  const feldName = (feld: string) => tv.felder[feld as keyof typeof tv.felder] ?? feld;

  return (
    <div className="max-w-6xl space-y-6">
      <Seitenkopf
        titel={`${tv.titel}: ${tv.arten[auslese.art]}`}
        beschreibung={
          <>
            <Link href={vertrag.href} className="hover:underline">
              {vertrag.titel}
            </Link>
            {` · ${tv.dokument}: ${dokument.titel} · ${fuelle(tv.lauf, { datum: f.datumZeit(auslese.erstelltAm) })} · ${auslese.modell}`}
            {auslese.benutzer ? ` · ${auslese.benutzer.name}` : ""}
          </>
        }
        zurueck={{ href: `${vertrag.href}#vertragsangaben`, text: vertrag.titel }}
      />

      {auslese.status === "FEHLER" || !e ? (
        <Karte>
          <p className="text-sm text-red-700">{fuelle(tv.fehler, { fehler: auslese.fehler ?? "–" })}</p>
        </Karte>
      ) : (
        <>
          {auslese.modell === tv.demoModell && <p className="text-xs text-amber-700">{tv.demoHinweis}</p>}
          {e.gekuerzt && <Marke ton="warnung">{tv.gekuerzt}</Marke>}
          {e.zusammenfassung && (
            <Karte titel={tv.zusammenfassung}>
              <p className="text-sm text-slate-700">{e.zusammenfassung}</p>
            </Karte>
          )}

          <Formular aktion={angabenUebernehmen.bind(null, id)} absenden={tv.uebernehmenKnopf}>
            <Karte titel={tv.vorschlag}>
              {e.vorschlaege.length === 0 ? (
                <Leer>{tv.keineAngaben}</Leer>
              ) : (
                <Tabelle>
                  <thead>
                    <tr>
                      <th>{tv.uebernehmen}</th>
                      <th>{tv.feld}</th>
                      <th>{tv.vorschlag}</th>
                      <th>{tv.bisher}</th>
                      <th>{tv.fundstelle}</th>
                      <th>{tv.pruefung}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {e.vorschlaege.map((v) => {
                      const def = feldDefinition(auslese.art, v.feld);
                      const bisher = vertrag.werte[v.feld] ?? null;
                      const istGleich = gleich(v.typ, bisher, v.wert);
                      // Vorauswahl nur, wenn geprüft und kein anderer Wert überschrieben wird.
                      const vorwahl = v.pruefung === "ok" && (bisher === null || istGleich) && !uebernommen.includes(v.feld);
                      return (
                        <tr key={v.feld} data-feld={v.feld}>
                          <td>
                            <input type="checkbox" name="feld" value={v.feld} defaultChecked={vorwahl} disabled={!schreiben} aria-label={`${tv.uebernehmen}: ${feldName(v.feld)}`} />
                          </td>
                          <td className="font-medium">
                            {feldName(v.feld)}
                            {uebernommen.includes(v.feld) && (
                              <div>
                                <Marke ton="gut">{tv.uebernommen}</Marke>
                              </div>
                            )}
                          </td>
                          <td>
                            {angabeText(v.typ, v.feld, v.wert, f, t)}
                            {v.hinweis && <div className="text-xs text-slate-500">{v.hinweis}</div>}
                          </td>
                          <td className="text-xs text-slate-600">
                            {angabeText(v.typ, v.feld, bisher, f, t)}
                            <div>{!def?.spalte ? tv.nurAngabe : istGleich ? tv.gleich : bisher !== null ? <span className="text-amber-700">{tv.ueberschreibt}</span> : null}</div>
                            {v.feld === "anfangsmiete" && <div>{tv.anfangsmieteHinweis}</div>}
                          </td>
                          <td className="max-w-md text-xs text-slate-600">
                            <div className="font-medium">{fuelle(tv.seite, { seite: v.seite })}</div>
                            <blockquote className="border-l-2 border-slate-200 pl-2 break-words italic">„{v.zitat}“</blockquote>
                          </td>
                          <td>
                            <Marke ton={v.pruefung === "ok" ? "gut" : "warnung"}>{tv.pruefungen[v.pruefung]}</Marke>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Tabelle>
              )}
            </Karte>

            {auslese.art === "KREDITVERTRAG" && e.covenants.length > 0 && (
              <Karte titel={tv.covenants}>
                <Tabelle>
                  <thead>
                    <tr>
                      <th>{tv.uebernehmen}</th>
                      <th>{t.kredite.kennzahl}</th>
                      <th>{tv.vorschlag}</th>
                      <th>{tv.fundstelle}</th>
                      <th>{tv.pruefung}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {e.covenants.map((c, i) => {
                      const vorhanden = daten.covenants.some((x) => x.kennzahl === c.kennzahl && x.vergleich === c.vergleich && x.schwellenwert !== null && dezimal(x.schwellenwert).equals(dezimal(c.schwellenwert)));
                      return (
                        <tr key={i} data-covenant={c.kennzahl}>
                          <td>
                            <input type="checkbox" name="covenant" value={i} defaultChecked={c.pruefung === "ok" && !vorhanden} disabled={!schreiben || vorhanden} aria-label={`${tv.uebernehmen}: ${c.kennzahl}`} />
                          </td>
                          <td className="font-medium">{c.kennzahl}</td>
                          <td>
                            {t.vergleiche[c.vergleich]} {istProzentKennzahl(c.kennzahl) ? f.prozent(c.schwellenwert, 2) : f.zahl(c.schwellenwert, 2)}
                            <div className="text-xs text-slate-500">{vorhanden ? tv.covenantVorhanden : tv.covenantNeu}</div>
                          </td>
                          <td className="max-w-md text-xs text-slate-600">
                            <div className="font-medium">{fuelle(tv.seite, { seite: c.seite })}</div>
                            <blockquote className="border-l-2 border-slate-200 pl-2 break-words italic">„{c.zitat}“</blockquote>
                          </td>
                          <td>
                            <Marke ton={c.pruefung === "ok" ? "gut" : "warnung"}>{tv.pruefungen[c.pruefung]}</Marke>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Tabelle>
              </Karte>
            )}
          </Formular>

          {e.nichtGefunden.length > 0 && (
            <Karte titel={tv.nichtGefunden}>
              <ul className="flex flex-wrap gap-2 text-sm">
                {e.nichtGefunden.map((x) => (
                  <li key={x}>
                    <Marke>{feldName(x)}</Marke>
                  </li>
                ))}
              </ul>
            </Karte>
          )}

          {e.verworfen.length > 0 && (
            <Karte titel={tv.verworfenTitel}>
              <p className="mb-2 text-xs text-slate-500">{tv.verworfenHinweis}</p>
              <ul className="space-y-1 text-sm">
                {e.verworfen.map((v, i) => (
                  <li key={i}>
                    {v.feld.startsWith("covenant:") ? v.feld.slice(9) : feldName(v.feld)}: „{v.wert}“{v.seite ? ` (${fuelle(tv.seite, { seite: v.seite })})` : ""} –{" "}
                    <span className="text-red-700">{tv.gruende[v.grund]}</span>
                  </li>
                ))}
              </ul>
            </Karte>
          )}
        </>
      )}

      {schreiben && darf(kontext.rechte, "kiAssistent", "schreiben") && (
        <Formular aktion={ausleseLoeschen.bind(null, id)} absenden={tv.loeschen} art="gefahr" bestaetigen={t.allgemein.loeschenBestaetigen} />
      )}
    </div>
  );
}
