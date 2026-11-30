import { notFound } from "next/navigation";
import { Formular } from "@/components/formular";
import { Ankreuzfeld, Feld, Felder, Karte, Leer, Marke, Seitenkopf, Tabelle, type Ton } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { isoDatum } from "@/lib/datum";
import { ladeDatenraum } from "@/lib/daten/datenraum";
import { raumFilter } from "@/lib/daten/transaktionsraum";
import { formatierer } from "@/lib/format";
import { leseFundstellen, raumStatus, type EreignisArt, type Fundstelle, type GepruefteRaumAntwort, type RaumStatus } from "@/lib/transaktionsraum";
import {
  alleFreigeben,
  antwortFreigeben,
  dokumentEntziehen,
  dokumentFreigeben,
  frageAblehnen,
  kiEntwurfErstellen,
  raumSchluesselErneuern,
  raumSpeichern,
  raumWiderrufen,
} from "../aktionen";

const STATUS_TON: Record<RaumStatus, Ton> = { aktiv: "gut", abgelaufen: "neutral", widerrufen: "schlecht" };
const FRAGE_TON: Record<"OFFEN" | "ENTWURF" | "BEANTWORTET" | "ABGELEHNT", Ton> = { OFFEN: "warnung", ENTWURF: "warnung", BEANTWORTET: "gut", ABGELEHNT: "neutral" };
const MAX_PROTOKOLL = 200;
const TEXTFELD = "mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm";

function FundstellenListe({ liste, t }: { liste: Fundstelle[]; t: ReturnType<typeof texte> }) {
  if (liste.length === 0) return null;
  return (
    <ul className="mt-2 space-y-1 text-xs text-slate-600">
      {liste.map((x, i) => (
        <li key={i}>
          <a href={`/api/dokumente/${x.dokumentId}#page=${x.seite}`} target="_blank" rel="noreferrer" className="font-medium hover:underline">
            {fuelle(t.transaktionen.fundstelle, { titel: x.titel, seite: x.seite })}
          </a>
          : „{x.zitat}“
        </li>
      ))}
    </ul>
  );
}

export default async function TransaktionsraumSeite({ params }: PageProps<"/transaktionen/[id]">) {
  const { id } = await params;
  const kontext = await pruefeZugriff("dokumente", "schreiben");
  const t = texte(kontext.mandant.sprache);
  const tt = t.transaktionen;
  const f = formatierer(kontext.mandant);
  const sicht = await sichtbarkeit(kontext);
  const raum = await kontext.db.transaktionsraum.findFirst({
    where: { AND: [{ id }, raumFilter(sicht)] },
    include: {
      gesellschaft: { select: { name: true } },
      haus: { select: { bezeichnung: true } },
      dokumente: { include: { dokument: { select: { id: true, titel: true, kategorie: true } } } },
      fragen: { orderBy: { gestelltAm: "desc" } },
      ereignisse: { orderBy: { zeitpunkt: "desc" }, take: MAX_PROTOKOLL },
    },
  });
  if (!raum) notFound();
  const status = raumStatus(raum);
  const bezugArt = raum.gesellschaftId ? "gesellschaft" : "haus";
  const bezugId = raum.gesellschaftId ?? raum.hausId ?? "";
  const kandidaten = await ladeDatenraum(kontext, bezugArt, bezugId, t.datenraum.ordner, { unbestaetigt: false });
  const freigegeben = new Set(raum.dokumente.map((d) => d.dokumentId));
  const kandidatIds = new Set(kandidaten?.eintraege.map((e) => e.dokument.id) ?? []);
  const seitenJeDokument = new Map(
    (await kontext.db.dokument.findMany({ where: { id: { in: [...kandidatIds, ...freigegeben] } }, select: { id: true, seitenAnzahl: true, _count: { select: { seiten: true } } } })).map((d) => [d.id, d._count.seiten]),
  );
  const ausserhalb = raum.dokumente.filter((d) => !kandidatIds.has(d.dokumentId));
  const titel = new Map(raum.dokumente.map((d) => [d.dokumentId, d.dokument.titel]));
  for (const e of kandidaten?.eintraege ?? []) titel.set(e.dokument.id, e.dokument.titel);
  const bezug = raum.gesellschaft ? fuelle(tt.bezugGesellschaft, { name: raum.gesellschaft.name }) : raum.haus ? fuelle(tt.bezugHaus, { name: raum.haus.bezeichnung }) : "–";

  return (
    <div className="max-w-6xl space-y-6">
      <Seitenkopf
        titel={raum.name}
        beschreibung={`${tt.arten[raum.art]} · ${raum.gegenpartei} · ${bezug}`}
        zurueck={{ href: "/transaktionen", text: tt.zurueck }}
        aktionen={
          <div className="flex flex-wrap items-center gap-2">
            <Marke ton={STATUS_TON[status]}>{status === "aktiv" ? fuelle(tt.statusBis, { datum: f.datum(isoDatum(raum.gueltigBis)) }) : tt.status[status]}</Marke>
            <span className="text-xs text-slate-500">{fuelle(tt.linkEnde, { ende: raum.schluesselEnde })}</span>
          </div>
        }
      />

      <Karte titel={tt.einstellungen}>
        <Formular aktion={raumSpeichern.bind(null, raum.id)} absenden={t.allgemein.speichern}>
          <Felder>
            <Feld name="gueltigBis" label={tt.gueltigBis} typ="date" wert={isoDatum(raum.gueltigBis)} pflicht />
          </Felder>
          <Ankreuzfeld name="fragenErlaubt" label={tt.fragenErlaubt} wert={raum.fragenErlaubt} />
        </Formular>
        <div className="mt-4 flex flex-wrap gap-3 border-t border-slate-100 pt-4">
          <Formular aktion={raumSchluesselErneuern.bind(null, raum.id)} absenden={tt.linkErneuern} bestaetigen={tt.linkErneuernFrage} art="sekundaer" />
          {!raum.widerrufenAm && <Formular aktion={raumWiderrufen.bind(null, raum.id)} absenden={tt.widerrufen} bestaetigen={tt.widerrufenFrage} art="gefahr" />}
        </div>
      </Karte>

      <Karte
        titel={`${tt.dokumente} (${freigegeben.size})`}
        aktionen={kandidaten && kandidaten.eintraege.length > 0 && <Formular aktion={alleFreigeben.bind(null, raum.id)} absenden={tt.alleFreigebenKnopf} bestaetigen={tt.alleFreigebenFrage} art="sekundaer" />}
      >
        <p className="mb-3 text-xs text-slate-500">{tt.dokumenteHinweis}</p>
        {!kandidaten || kandidaten.eintraege.length === 0 ? (
          <Leer>{tt.keineDokumente}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tt.dSpalten.titel}</th>
                <th>{tt.dSpalten.kategorie}</th>
                <th>{tt.dSpalten.datum}</th>
                <th>{tt.dSpalten.text}</th>
                <th>{tt.dSpalten.freigegeben}</th>
              </tr>
            </thead>
            <tbody>
              {kandidaten.eintraege.map(({ dokument: d }) => {
                const frei = freigegeben.has(d.id);
                const seiten = seitenJeDokument.get(d.id) ?? 0;
                return (
                  <tr key={d.id} data-dokument={d.titel} data-frei={frei ? "1" : "0"}>
                    <td>
                      <a href={`/api/dokumente/${d.id}`} target="_blank" rel="noreferrer" className="hover:underline">
                        {d.titel}
                      </a>
                    </td>
                    <td className="text-sm">{d.kategorie ?? "–"}</td>
                    <td className="text-sm">{d.dokumentDatum ? f.datum(d.dokumentDatum) : d.jahr ?? "–"}</td>
                    <td className="text-sm">{seiten ? fuelle(tt.seiten, { anzahl: seiten }) : <span className="text-amber-700">{tt.ohneText}</span>}</td>
                    <td>
                      {frei ? (
                        <span className="flex items-center gap-2">
                          <Marke ton="gut">✓</Marke>
                          <Formular aktion={dokumentEntziehen.bind(null, raum.id, d.id)} absenden={tt.entziehen} inline />
                        </span>
                      ) : (
                        <Formular aktion={dokumentFreigeben.bind(null, raum.id, d.id)} absenden={tt.freigeben} inline />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabelle>
        )}
        {ausserhalb.length > 0 && (
          <div className="mt-4">
            <p className="text-sm font-medium text-amber-800">{tt.nichtMehrImBezug}</p>
            <ul className="mt-1 space-y-1 text-sm">
              {ausserhalb.map((d) => (
                <li key={d.id} className="flex items-center gap-2">
                  {d.dokument.titel}
                  <Formular aktion={dokumentEntziehen.bind(null, raum.id, d.dokumentId)} absenden={tt.entziehen} inline />
                </li>
              ))}
            </ul>
          </div>
        )}
      </Karte>

      <Karte titel={tt.fragen}>
        {!raum.fragenErlaubt && <p className="mb-3 text-xs text-slate-500">{tt.fragenGesperrt}</p>}
        {raum.fragen.length === 0 ? (
          <Leer>{tt.keineFragen}</Leer>
        ) : (
          <div className="space-y-4">
            {raum.fragen.map((q) => {
              const entwurf = q.kiEntwurf as GepruefteRaumAntwort | null;
              const entwurfFundstellen = entwurf ? leseFundstellen(entwurf.fundstellen) : [];
              const abgeschlossen = q.status === "BEANTWORTET" || q.status === "ABGELEHNT";
              return (
                <div key={q.id} className="rounded-lg border border-slate-200 p-4" data-frage={q.status}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="text-sm font-medium whitespace-pre-line">{q.frage}</p>
                    <Marke ton={FRAGE_TON[q.status]}>{tt.frageStatus[q.status]}</Marke>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{fuelle(tt.gestellt, { name: q.gestelltVon, datum: f.datum(isoDatum(q.gestelltAm)) })}</p>

                  {abgeschlossen ? (
                    <div className="mt-3 rounded-md bg-slate-50 p-3">
                      <p className="text-sm whitespace-pre-line">{q.antwort}</p>
                      <FundstellenListe liste={leseFundstellen(q.fundstellen)} t={t} />
                      <p className="mt-2 text-xs text-slate-500">{fuelle(tt.beantwortet, { name: q.beantwortetVon ?? "–", datum: q.beantwortetAm ? f.datum(isoDatum(q.beantwortetAm)) : "–" })}</p>
                    </div>
                  ) : (
                    <div className="mt-3 space-y-3">
                      {q.kiFehler && <p className="text-sm text-red-700">{q.kiFehler}</p>}
                      <Formular aktion={kiEntwurfErstellen.bind(null, q.id)} absenden={entwurf ? tt.kiEntwurfNeu : tt.kiEntwurf} laeuftText={tt.kiLaeuft} art="sekundaer" />
                      {entwurf && (
                        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900" data-ki-entwurf>
                          <p className="font-medium">{fuelle(tt.entwurfVon, { modell: q.kiModell ?? "–" })}</p>
                          <p>{tt.entwurfHinweis}</p>
                          {entwurf.nichtBeantwortbar && <p className="mt-1">{tt.nichtBeantwortbar}</p>}
                          {entwurf.ohneBeleg && <p className="mt-1 font-medium">{tt.ohneBeleg}</p>}
                          {entwurf.gekuerzt && <p className="mt-1">{tt.gekuerzt}</p>}
                          {entwurf.verworfen?.length > 0 && <p className="mt-1">{fuelle(tt.verworfen, { anzahl: entwurf.verworfen.length })}</p>}
                        </div>
                      )}
                      <Formular aktion={antwortFreigeben.bind(null, q.id)} absenden={tt.antwortFreigeben} bestaetigen={tt.antwortFreigebenFrage}>
                        <label className="block text-sm">
                          <span className="font-medium text-slate-700">{tt.antwort}</span>
                          <textarea name="antwort" rows={5} required maxLength={6000} defaultValue={entwurf?.antwort ?? ""} className={TEXTFELD} />
                        </label>
                        {entwurfFundstellen.length > 0 && (
                          <fieldset className="space-y-1">
                            <legend className="text-sm font-medium text-slate-700">{tt.fundstellen}</legend>
                            {entwurfFundstellen.map((x, i) => (
                              <label key={i} className="flex items-start gap-2 text-xs text-slate-700">
                                <input type="checkbox" name="fundstelle" value={i} defaultChecked className="mt-0.5 h-4 w-4 rounded border-slate-300" />
                                <span>
                                  <a href={`/api/dokumente/${x.dokumentId}#page=${x.seite}`} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                                    {fuelle(tt.fundstelle, { titel: x.titel, seite: x.seite })}
                                  </a>
                                  : „{x.zitat}“
                                </span>
                              </label>
                            ))}
                          </fieldset>
                        )}
                      </Formular>
                      <details className="text-sm">
                        <summary className="cursor-pointer text-slate-600">{tt.ablehnen}</summary>
                        <Formular aktion={frageAblehnen.bind(null, q.id)} absenden={tt.ablehnen} art="sekundaer" className="mt-2 space-y-2">
                          <label className="block text-sm">
                            <span className="font-medium text-slate-700">{tt.begruendung}</span>
                            <textarea name="begruendung" rows={2} required maxLength={6000} placeholder={tt.begruendungPlatzhalter} className={TEXTFELD} />
                          </label>
                        </Formular>
                      </details>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Karte>

      <Karte titel={tt.protokoll}>
        <p className="mb-3 text-xs text-slate-500">
          {tt.protokollHinweis} {raum.ereignisse.length === MAX_PROTOKOLL && `(${fuelle(tt.mehrProtokoll, { anzahl: MAX_PROTOKOLL })})`}
        </p>
        <Tabelle>
          <thead>
            <tr>
              <th>{tt.pSpalten.zeitpunkt}</th>
              <th>{tt.pSpalten.art}</th>
              <th>{tt.pSpalten.wer}</th>
              <th>{tt.pSpalten.gegenstand}</th>
            </tr>
          </thead>
          <tbody>
            {raum.ereignisse.map((e) => (
              <tr key={e.id} data-ereignis={e.art}>
                <td className="text-sm whitespace-nowrap">{f.datumZeit(e.zeitpunkt)}</td>
                <td className="text-sm">{tt.ereignisse[e.art as EreignisArt] ?? e.art}</td>
                <td className="text-sm">{e.wer}</td>
                <td className="text-sm">{[e.dokumentId ? (titel.get(e.dokumentId) ?? e.dokumentId) : null, e.detail].filter(Boolean).join(" · ") || "–"}</td>
              </tr>
            ))}
          </tbody>
        </Tabelle>
      </Karte>
    </div>
  );
}
