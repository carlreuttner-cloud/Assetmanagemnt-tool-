/**
 * HV-Konten eines Hauses: jüngster belegter Kontostand je Konto mit Stichtag und Quelle,
 * Rückstände und Kautionen laut HV-Bericht, letzte Überweisung an die Gesellschaft. Die Entwicklung
 * über die Zeit ist nur aufklappbar. Erfassung von Hand oder aus dem HV-Bericht (Vorschlag).
 */
import { Bearbeitbar } from "@/components/bearbeitbar";
import { Liniendiagramm } from "@/components/diagramme";
import { Formular } from "@/components/formular";
import { Begriff, Hinweismarke, MitHerleitung, Unbekannt } from "@/components/herleitung";
import { HvBerichtVorschlag, type OffeneAuslese } from "@/components/hv-bericht-vorschlag";
import { Auswahl, Feld, Felder, Karte, Leer, Tabelle, rechts } from "@/components/ui";
import { fuelle, type Texte } from "@/i18n";
import type { Wertquellen } from "@/lib/daten/bearbeiten";
import type { HvKontoDaten } from "@/lib/daten/hv-konten";
import type { IsoDatum } from "@/lib/datum";
import type { Formatierer } from "@/lib/format";
import { ALT_GRENZE_TAGE, ibanLesbar, letzterStand } from "@/lib/hv-konto";
import { NurBeimBearbeiten } from "@/components/bearbeiten";
import { hvBerichtAuslesen, hvEintragLoeschen, hvKontoAnlegen, hvKontostandErfassen, hvUeberweisungErfassen } from "./hv-aktionen";

export function HvKontenKarte({
  hausId,
  konten,
  auslesen,
  dokumente,
  einheiten,
  stichtag,
  darf,
  darfDokumente,
  details,
  quellen,
  t,
  f,
}: {
  hausId: string;
  konten: HvKontoDaten[];
  auslesen: OffeneAuslese[];
  /** vorhandene Dokumente des Hauses zum Auslesen */
  dokumente: Array<{ id: string; titel: string }>;
  einheiten: Array<{ id: string; bezeichnung: string }>;
  stichtag: IsoDatum;
  darf: boolean;
  darfDokumente: boolean;
  /** Hausverwaltungsdetails (Rückstände) sichtbar */
  details: boolean;
  quellen: Wertquellen;
  t: Texte;
  f: Formatierer;
}) {
  const th = t.hvKonten;
  const eb = (id: string) => ({ tabelle: "HvKonto" as const, id, darf, quellen, t, f });
  return (
    <Karte titel={<span id="hv-konten"><Begriff k="HvKonto" t={t}>{th.titel}</Begriff></span>}>
      <p className="mb-3 text-xs text-slate-500">{th.hinweis}</p>
      {konten.length > 0 && <p className="mb-3 text-xs text-slate-500">{th.mindestbestandHinweis}</p>}
      {auslesen.map((a) => (
        <div key={a.id} className="mb-4">
          <HvBerichtVorschlag a={a} haeuser={[]} einheiten={einheiten} darf={darf} t={t} f={f} />
        </div>
      ))}
      {konten.length === 0 ? (
        <Leer>{th.keine}</Leer>
      ) : (
        <div className="space-y-4">
          {konten.map((k) => {
            const { stand, alterTage, veraltet } = letzterStand(k.staende, stichtag);
            const letzte = k.ueberweisungen.filter((u) => u.datum <= stichtag).at(-1) ?? null;
            return (
              <div key={k.id} className="rounded-md border border-slate-200 p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="text-sm">
                    <span className="font-medium">
                      <Bearbeitbar {...eb(k.id)} feld="bezeichnung" wert={k.bezeichnung} anzeige={k.bezeichnung ?? th.konto} />
                    </span>
                    {" · "}
                    <Bearbeitbar {...eb(k.id)} feld="bank" wert={k.bank} anzeige={k.bank ?? <Unbekannt t={t} />} />
                    {" · "}
                    <span className="tabular-nums">
                      <Bearbeitbar {...eb(k.id)} feld="iban" wert={k.iban} anzeige={k.iban ? ibanLesbar(k.iban) : <Unbekannt t={t} />} />
                    </span>
                    {k.hausverwaltung && <div className="text-xs text-slate-500">{th.hausverwaltung}: {k.hausverwaltung.name}</div>}
                    {k.aufgeloestAm && <div className="text-xs text-slate-500">{fuelle(th.aufgeloest, { datum: f.datum(k.aufgeloestAm) })}</div>}
                  </div>
                  <div className="text-right text-sm">
                    {stand ? (
                      <MitHerleitung
                        wert={
                          <span className="text-base font-semibold tabular-nums">
                            {f.betrag(stand.betrag)}
                            {veraltet && <Hinweismarke>{fuelle(th.veraltet, { tage: ALT_GRENZE_TAGE })}</Hinweismarke>}
                          </span>
                        }
                        herleitung={{ quelle: stand.quelle, stichtag: f.datum(stand.stichtag), hinweis: alterTage !== null && veraltet ? fuelle(th.veraltet, { tage: ALT_GRENZE_TAGE }) : undefined }}
                        t={t}
                        ausrichtung="rechts"
                      />
                    ) : (
                      <Unbekannt t={t} grund={th.keinStand} />
                    )}
                    {stand && <div className="text-xs text-slate-500">{th.stichtag} {f.datum(stand.stichtag)}</div>}
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs text-slate-600" data-mindestbestand>
                  <span>
                    <Begriff k="MindestbestandHv" t={t}>{th.mindestbestand}</Begriff>:
                  </span>
                  <Bearbeitbar {...eb(k.id)} feld="mindestbestand" wert={k.mindestbestand} anzeige={k.mindestbestand ? f.betrag(k.mindestbestand) : <span className="text-slate-500">{th.mindestbestandLeer}</span>} />
                  <span className="text-slate-500">·</span>
                  <span>{th.mindestbestandQuelle}:</span>
                  <Bearbeitbar {...eb(k.id)} feld="mindestbestandQuelle" wert={k.mindestbestandQuelle} anzeige={k.mindestbestandQuelle ?? <span className="text-slate-500">–</span>} />
                </div>
                {stand && (
                  <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-600">
                    {details && (
                      <span>
                        {th.rueckstaende}: {stand.mietrueckstaende ? f.betrag(stand.mietrueckstaende) : <Unbekannt t={t} />}
                      </span>
                    )}
                    <span>
                      {th.kautionen}: {stand.kautionen ? f.betrag(stand.kautionen) : <Unbekannt t={t} />}
                    </span>
                    {letzte && (
                      <span>
                        {th.ueberweisungen}: <MitHerleitung wert={`${f.datum(letzte.datum)} · ${f.betrag(letzte.betrag)}`} herleitung={{ quelle: letzte.quelle }} t={t} />
                      </span>
                    )}
                  </div>
                )}
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm text-teal-700 hover:underline">
                    {fuelle(th.entwicklung, { anzahl: k.staende.length, ueberweisungen: k.ueberweisungen.length })}
                  </summary>
                  <div className="mt-3 space-y-4">
                    {k.staende.length > 1 && (
                      <div>
                        <p className="mb-1 text-xs font-medium text-slate-600">{th.diagramm}</p>
                        <Liniendiagramm formatY={(w) => f.betragGanz(w)} formatX={(d) => f.datum(d)} nullLinie reihen={[{ name: th.reihe, punkte: k.staende.map((s) => ({ x: s.stichtag, y: s.betrag })) }]} />
                      </div>
                    )}
                    {k.staende.length > 0 && (
                      <Tabelle>
                        <thead>
                          <tr>
                            <th>{th.stichtag}</th>
                            <th className={rechts}>{th.stand}</th>
                            {details && <th className={rechts}>{th.rueckstaende}</th>}
                            <th className={rechts}>{th.kautionen}</th>
                            <th>{th.quelle}</th>
                            {darf && <th />}
                          </tr>
                        </thead>
                        <tbody>
                          {[...k.staende].reverse().map((s) => (
                            <tr key={s.id}>
                              <td data-sortwert={s.stichtag}>{f.datum(s.stichtag)}</td>
                              <td className={rechts} data-sortwert={s.betrag.toFixed(2)}>{f.betrag(s.betrag)}</td>
                              {details && <td className={rechts} data-sortwert={s.mietrueckstaende?.toFixed(2) ?? ""}>{s.mietrueckstaende ? f.betrag(s.mietrueckstaende) : <Unbekannt t={t} />}</td>}
                              <td className={rechts} data-sortwert={s.kautionen?.toFixed(2) ?? ""}>{s.kautionen ? f.betrag(s.kautionen) : <Unbekannt t={t} />}</td>
                              <td className="text-xs text-slate-600">
                                {s.dokumentId ? <a href={`/api/dokumente/${s.dokumentId}`} className="underline">{s.quelle}</a> : s.quelle}
                              </td>
                              {darf && (
                                <td>
                                  <NurBeimBearbeiten><Formular aktion={hvEintragLoeschen.bind(null, "stand", k.id, s.id)} absenden={th.loeschen} art="sekundaer" bestaetigen={th.loeschenFrage} inline /></NurBeimBearbeiten>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </Tabelle>
                    )}
                    {k.ueberweisungen.length > 0 && (
                      <Tabelle>
                        <thead>
                          <tr>
                            <th>{th.datum}</th>
                            <th className={rechts}>{th.betrag}</th>
                            <th>{th.verwendungszweck}</th>
                            <th>{th.quelle}</th>
                            {darf && <th />}
                          </tr>
                        </thead>
                        <tbody>
                          {[...k.ueberweisungen].reverse().map((u) => (
                            <tr key={u.id}>
                              <td data-sortwert={u.datum}>{f.datum(u.datum)}</td>
                              <td className={rechts} data-sortwert={u.betrag.toFixed(2)}>{f.betrag(u.betrag)}</td>
                              <td>{u.verwendungszweck ?? ""}</td>
                              <td className="text-xs text-slate-600">{u.quelle}</td>
                              {darf && (
                                <td>
                                  <NurBeimBearbeiten><Formular aktion={hvEintragLoeschen.bind(null, "ueberweisung", k.id, u.id)} absenden={th.loeschen} art="sekundaer" bestaetigen={th.loeschenFrage} inline /></NurBeimBearbeiten>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </Tabelle>
                    )}
                    {darf && (
                      <div className="grid gap-4 md:grid-cols-2">
                        <Formular aktion={hvKontostandErfassen.bind(null, k.id)} absenden={th.standErfassen} zuruecksetzen>
                          <p className="text-sm font-medium">{th.standErfassen}</p>
                          <Felder>
                            <Feld name="stichtag" label={th.stichtag} typ="date" pflicht />
                            <Feld name="betrag" label={th.stand} inputMode="decimal" pflicht />
                            {details && <Feld name="mietrueckstaende" label={th.rueckstaende} inputMode="decimal" />}
                            <Feld name="kautionen" label={th.kautionen} inputMode="decimal" />
                            <Feld name="quelle" label={th.quelle} hinweis={th.quelleHinweis} breit />
                          </Felder>
                        </Formular>
                        <Formular aktion={hvUeberweisungErfassen.bind(null, k.id)} absenden={th.ueberweisungErfassen} zuruecksetzen>
                          <p className="text-sm font-medium">{th.ueberweisungErfassen}</p>
                          <Felder>
                            <Feld name="datum" label={th.datum} typ="date" pflicht />
                            <Feld name="betrag" label={th.betrag} inputMode="decimal" pflicht />
                            <Feld name="verwendungszweck" label={th.verwendungszweck} />
                            <Feld name="quelle" label={th.quelle} hinweis={th.quelleHinweis} breit />
                          </Felder>
                        </Formular>
                      </div>
                    )}
                  </div>
                </details>
              </div>
            );
          })}
        </div>
      )}
      {darf && (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {darfDokumente && (
            <details>
              <summary className="cursor-pointer text-sm text-teal-700 hover:underline">{th.berichtHochladen}</summary>
              <div className="mt-2">
                <Formular aktion={hvBerichtAuslesen.bind(null, hausId)} absenden={th.auslesen} laeuftText={th.liestAus}>
                  <p className="text-xs text-slate-500">{th.berichtHinweis}</p>
                  <Feld name="datei" label={th.datei} typ="file" accept=".pdf,.png,.jpg,.jpeg,.xlsx" />
                  {dokumente.length > 0 && <Auswahl name="dokumentId" label={th.vorhandenesDokument} leerText={th.keinDokument} optionen={dokumente.map((d) => ({ wert: d.id, text: d.titel }))} />}
                </Formular>
              </div>
            </details>
          )}
          <details>
            <summary className="cursor-pointer text-sm text-teal-700 hover:underline">{th.kontoAnlegen}</summary>
            <div className="mt-2">
              <Formular aktion={hvKontoAnlegen.bind(null, hausId)} absenden={th.kontoAnlegen} zuruecksetzen>
                <Felder>
                  <Feld name="bezeichnung" label={th.bezeichnung} />
                  <Feld name="bank" label={th.bank} />
                  <Feld name="iban" label={th.iban} breit />
                </Felder>
              </Formular>
            </div>
          </details>
        </div>
      )}
    </Karte>
  );
}
