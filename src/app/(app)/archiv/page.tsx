import Link from "next/link";
import { Formular } from "@/components/formular";
import { Begriff } from "@/components/herleitung";
import { Kachel, Kacheln, Karte, Leer, Marke, Seitenkopf, Tabelle } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { AUFBEWAHRUNG, VERTRAG_GRUNDLAGE, fristVorschlag } from "@/lib/archiv";
import { heute, isoDatum } from "@/lib/datum";
import { dokumentFilter } from "@/lib/daten/dateien";
import { formatierer } from "@/lib/format";
import { archivPruefen, dokumentArchivieren, fristVerlaengern } from "./aktionen";

const MAX_OFFEN = 100;
const DATUM = "rounded-md border border-slate-300 bg-white px-2 py-1 text-sm";

export default async function ArchivSeite() {
  const kontext = await pruefeZugriff("dokumente");
  const t = texte(kontext.mandant.sprache);
  const ta = t.archiv;
  const f = formatierer(kontext.mandant);
  const schreiben = darf(kontext.rechte, "dokumente", "schreiben");
  const admin = kontext.rolle === "ADMIN" && !kontext.rechte.nurLesen;
  const filter = dokumentFilter(await sichtbarkeit(kontext));
  const stichtag = heute();
  const auswahl = { id: true, titel: true, kategorie: true, dokumentDatum: true, jahr: true, pruefsumme: true, archiviertAm: true, archiviertVon: true, aufbewahrenBis: true } as const;
  const [archiviert, offen, anzahlOffen, letztePruefung] = await Promise.all([
    kontext.db.dokument.findMany({ where: { ...filter, archiviertAm: { not: null } }, orderBy: { aufbewahrenBis: "asc" }, select: auswahl }),
    kontext.db.dokument.findMany({ where: { ...filter, archiviertAm: null, bestaetigt: true }, orderBy: { titel: "asc" }, take: MAX_OFFEN, select: auswahl }),
    kontext.db.dokument.count({ where: { ...filter, archiviertAm: null, bestaetigt: true } }),
    kontext.db.archivpruefung.findFirst({ orderBy: { zeitpunkt: "desc" } }),
  ]);
  const abgelaufen = archiviert.filter((d) => d.aufbewahrenBis && isoDatum(d.aufbewahrenBis) < stichtag).length;
  const abweichend = (letztePruefung?.abweichend as Array<{ dokumentId: string; titel: string; grund: string }> | undefined) ?? [];

  return (
    <div className="max-w-6xl space-y-6">
      <Seitenkopf titel={ta.titel} beschreibung={ta.beschreibung} />

      <Kacheln>
        <Kachel titel={ta.kacheln.archiviert} wert={archiviert.length} />
        <Kachel titel={ta.kacheln.offen} wert={anzahlOffen} />
        <Kachel titel={ta.kacheln.abgelaufen} wert={abgelaufen} unter={ta.kacheln.abgelaufenUnter} />
        <Kachel
          titel={ta.kacheln.pruefung}
          wert={letztePruefung ? f.datumZeit(letztePruefung.zeitpunkt) : <span className="text-slate-500">{ta.nieGeprueft}</span>}
          unter={letztePruefung ? fuelle(abweichend.length ? ta.pruefungUnterFehler : ta.pruefungUnterOk, { anzahl: letztePruefung.anzahl, fehler: abweichend.length }) : undefined}
          ton={letztePruefung ? (abweichend.length ? "schlecht" : "gut") : "warnung"}
        />
      </Kacheln>

      <Karte titel={ta.regelnTitel}>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
          {ta.regeln.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-slate-600">{ta.fristenTitel}</summary>
          <p className="mt-2 text-xs text-slate-500">{ta.fristenHinweis}</p>
          <Tabelle>
            <thead>
              <tr>
                <th>{ta.spalten.kategorie}</th>
                <th>{ta.spalten.jahre}</th>
                <th>{ta.spalten.grundlage}</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(AUFBEWAHRUNG).map(([k, r]) => (
                <tr key={k}>
                  <td>{k}</td>
                  <td>{r.jahre}</td>
                  <td className="text-xs">{r.grundlage}</td>
                </tr>
              ))}
              <tr>
                <td>{ta.vertraegeZeile}</td>
                <td>{ta.vertraegeJahre}</td>
                <td className="text-xs">{VERTRAG_GRUNDLAGE}</td>
              </tr>
            </tbody>
          </Tabelle>
        </details>
      </Karte>

      <Karte titel={ta.pruefungTitel} aktionen={schreiben && archiviert.length > 0 && <Formular aktion={archivPruefen} absenden={ta.pruefen} laeuftText={ta.prueftLaeuft} art="sekundaer" />}>
        <p className="text-xs text-slate-500">
          {ta.pruefungHinweis} <Begriff k="Pruefsumme" t={t}>{t.glossar.Pruefsumme.kurz}</Begriff>, <Begriff k="GoBD" t={t}>GoBD</Begriff>
        </p>
        {abweichend.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm text-red-800" data-archiv-abweichend>
            {abweichend.map((a) => (
              <li key={a.dokumentId}>
                <Link href={`/import/dokumente/${a.dokumentId}`} className="hover:underline">
                  {a.titel}
                </Link>
                : {ta.gruende[a.grund as keyof typeof ta.gruende] ?? a.grund}
              </li>
            ))}
          </ul>
        )}
      </Karte>

      <Karte titel={`${ta.archivListe} (${archiviert.length})`}>
        {archiviert.length === 0 ? (
          <Leer>{ta.keineArchiviert}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{ta.spalten.dokument}</th>
                <th>{ta.spalten.archiviert}</th>
                <th>{ta.spalten.bis}</th>
                <th>{ta.spalten.pruefsumme}</th>
              </tr>
            </thead>
            <tbody>
              {archiviert.map((d) => {
                const bis = isoDatum(d.aufbewahrenBis);
                return (
                  <tr key={d.id} data-archiviert={d.titel}>
                    <td>
                      <Link href={`/import/dokumente/${d.id}`} className="hover:underline">
                        {d.titel}
                      </Link>
                      <div className="text-xs text-slate-500">{d.kategorie ?? "–"}</div>
                    </td>
                    <td className="text-sm">{`${f.datum(isoDatum(d.archiviertAm))} · ${d.archiviertVon ?? "–"}`}</td>
                    <td className="text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        {bis ? <Marke ton={bis < stichtag ? "neutral" : "gut"}>{f.datum(bis)}</Marke> : <Marke ton="gut">{ta.unbefristet}</Marke>}
                        {schreiben && (bis || admin) && (
                          <Formular aktion={fristVerlaengern.bind(null, d.id)} absenden={bis ? ta.verlaengern : ta.fristendeSetzen} art="sekundaer" className="flex flex-wrap items-center gap-2">
                            <input type="date" name="aufbewahrenBis" defaultValue={bis ?? ""} min={bis ?? stichtag} className={DATUM} aria-label={ta.aufbewahrenBis} />
                            {bis && (
                              <label className="flex items-center gap-1 text-xs">
                                <input type="checkbox" name="unbefristet" /> {ta.unbefristetFeld}
                              </label>
                            )}
                          </Formular>
                        )}
                      </div>
                    </td>
                    <td className="font-mono text-xs" title={d.pruefsumme ?? ""}>
                      {d.pruefsumme ? `${d.pruefsumme.slice(0, 12)}…` : "–"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabelle>
        )}
      </Karte>

      {schreiben && (
        <Karte titel={`${ta.offenListe} (${anzahlOffen})`}>
          <p className="mb-3 text-xs text-slate-500">{anzahlOffen > MAX_OFFEN ? fuelle(ta.offenMehr, { anzahl: MAX_OFFEN }) : ta.offenHinweis}</p>
          {offen.length === 0 ? (
            <Leer>{ta.keineOffen}</Leer>
          ) : (
            <Tabelle>
              <thead>
                <tr>
                  <th>{ta.spalten.dokument}</th>
                  <th>{ta.spalten.datum}</th>
                  <th>{ta.spalten.vorschlag}</th>
                  <th>{ta.spalten.archivieren}</th>
                </tr>
              </thead>
              <tbody>
                {offen.map((d) => {
                  const v = fristVorschlag(d.kategorie, isoDatum(d.dokumentDatum));
                  return (
                    <tr key={d.id} data-offen={d.titel}>
                      <td>
                        <Link href={`/import/dokumente/${d.id}`} className="hover:underline">
                          {d.titel}
                        </Link>
                        <div className="text-xs text-slate-500">{d.kategorie ?? "–"}</div>
                      </td>
                      <td className="text-sm">{d.dokumentDatum ? f.datum(isoDatum(d.dokumentDatum)) : d.jahr ?? "–"}</td>
                      <td className="text-sm">
                        {"dauerhaft" in v ? (
                          <span title={v.grundlage}>{v.mindestBis ? fuelle(ta.vorschlagDauerhaft, { datum: f.datum(v.mindestBis) }) : ta.vorschlagDauerhaftOhneDatum}</span>
                        ) : "jahre" in v ? (
                          <span title={v.grundlage}>{fuelle(ta.vorschlag, { datum: f.datum(v.bis), jahre: v.jahre, beginn: v.beginn })}</span>
                        ) : (
                          <span className="text-amber-700">{ta.ohneVorschlag[v.grund]}</span>
                        )}
                      </td>
                      <td>
                        {d.pruefsumme ? (
                          <Formular aktion={dokumentArchivieren.bind(null, d.id)} absenden={ta.archivieren} bestaetigen={ta.archivierenFrage} art="sekundaer" className="flex flex-wrap items-center gap-2">
                            <input type="date" name="aufbewahrenBis" defaultValue={v.bis ?? ""} min={stichtag} className={DATUM} aria-label={ta.aufbewahrenBis} />
                            <label className="flex items-center gap-1 text-xs">
                              <input type="checkbox" name="unbefristet" defaultChecked={"dauerhaft" in v} /> {ta.unbefristetFeld}
                            </label>
                          </Formular>
                        ) : (
                          <span className="text-xs text-amber-700">{ta.ohnePruefsumme}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Tabelle>
          )}
        </Karte>
      )}
    </div>
  );
}
