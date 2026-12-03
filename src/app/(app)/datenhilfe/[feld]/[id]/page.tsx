import Link from "next/link";
import { notFound } from "next/navigation";
import { HilfeBlock } from "@/components/datenhilfe";
import { Formular } from "@/components/formular";
import { Unbekannt } from "@/components/herleitung";
import { Angaben, Auswahl, Feld, Felder, Karte, Leer, Marke, Seitenkopf, Tabelle } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { ladeHilfeZiel } from "@/lib/daten/datenhilfe";
import { hilfeEintrag, istHilfeFeld } from "@/lib/datenhilfe";
import type { Formatierer } from "@/lib/format";
import { formatierer } from "@/lib/format";
import type { GepruefteZahl } from "@/lib/zahlauslese";
import { hochladenUndAuslesen, selbstEingeben, vorschlagUebernehmen } from "../../aktionen";

function zeige(typ: "betrag" | "prozent" | "datum" | "flaeche", roh: string, f: Formatierer): string {
  if (typ === "datum") return f.datum(roh);
  if (typ === "prozent") return f.prozent(roh, 3);
  if (typ === "flaeche") return f.flaeche(roh);
  return f.betrag(roh);
}

/**
 * „Wert nachtragen“ für einen fehlenden Ausgangswert (Teil 3): woher die Zahl kommt (zentrale
 * Tabelle), Dokument hochladen mit KI-Auslese als Vorschlag, oder selbst eingeben.
 */
export default async function DatenhilfePage({ params }: PageProps<"/datenhilfe/[feld]/[id]">) {
  const { feld, id } = await params;
  if (!istHilfeFeld(feld)) notFound();
  const e = hilfeEintrag(feld);
  const kontext = await pruefeZugriff(e.bereich);
  const t = texte(kontext.mandant.sprache);
  const th = t.datenhilfe;
  const f = formatierer(kontext.mandant);
  const ziel = await ladeHilfeZiel(kontext, feld, decodeURIComponent(id));
  const schreiben = darf(kontext.rechte, e.bereich, "schreiben");
  const hochladen = schreiben && darf(kontext.rechte, "dokumente", "schreiben");
  const ki = darf(kontext.rechte, "kiAssistent", "schreiben");
  const erfassung = e.ziel.art === "erfassung" ? e.ziel.pfad(ziel.id) : null;
  const bezug = e.bezug === "haus" ? { hausId: ziel.id } : e.bezug === "kredit" ? { kreditId: ziel.id } : { einheitId: ziel.id };
  const [auslesen, dokumente] = await Promise.all([
    darf(kontext.rechte, "kiAssistent")
      ? kontext.db.zahlauslese.findMany({ where: { feld, ...bezug }, orderBy: { erstelltAm: "desc" }, take: 20, include: { dokument: { select: { id: true, titel: true } } } })
      : Promise.resolve([]),
    hochladen ? kontext.db.dokument.findMany({ where: ziel.dokumentBezug, orderBy: { erstelltAm: "desc" }, take: 50, select: { id: true, titel: true } }) : Promise.resolve([]),
  ]);
  const feldName = th.felder[feld];

  return (
    <div className="max-w-4xl space-y-6">
      <Seitenkopf titel={fuelle(th.seitenTitel, { feld: feldName })} beschreibung={<Link href={ziel.pfad} className="hover:underline">{ziel.name}</Link>} zurueck={{ href: ziel.pfad, text: ziel.name }} />

      <Karte titel={th.titel}>
        <div className="space-y-4 text-sm">
          <Angaben
            eintraege={[
              [th.objekt, ziel.name],
              [
                th.aktuell,
                ziel.aktuell === null ? (
                  <Unbekannt t={t} />
                ) : (
                  <>
                    {zeige(e.typ, ziel.aktuell, f)}
                    {ziel.aktuellStichtag && <span className="text-xs font-normal text-slate-500"> ({t.allgemein.stand} {f.datum(ziel.aktuellStichtag)})</span>}
                  </>
                ),
              ],
            ]}
          />
          <HilfeBlock verweis={{ feld }} t={t} />
          {!schreiben && <p className="text-amber-700">{th.nurLesen}</p>}
          {erfassung && schreiben && (
            <p>
              <Link href={erfassung} className="text-sky-700 underline">
                {th.zurErfassung}
              </Link>
            </p>
          )}
        </div>
      </Karte>

      {hochladen && (
        <Karte titel={<span id="hochladen">{th.hochladen}</span>}>
          <p className="mb-3 text-sm text-slate-600">{erfassung || !ki ? th.hochladenOhneAuslese : th.hochladenHinweis}</p>
          <Formular aktion={hochladenUndAuslesen.bind(null, feld, ziel.id)} absenden={erfassung || !ki ? th.nurHochladen : th.auslesen} laeuftText={th.laeuft}>
            <Felder>
              <Feld name="datei" label={th.datei} typ="file" accept="application/pdf,image/jpeg,image/png,image/webp" />
              {dokumente.length > 0 && (
                <Auswahl name="dokumentId" label={th.vorhandenesDokument} leerText={th.keinVorhandenes} optionen={dokumente.map((d) => ({ wert: d.id, text: d.titel }))} />
              )}
            </Felder>
          </Formular>
        </Karte>
      )}

      {auslesen.length > 0 && (
        <Karte titel={th.vorschlaege}>
          <Tabelle>
            <thead>
              <tr>
                <th>{t.vertragsauslese.dokument}</th>
                <th>{th.vorschlag}</th>
                <th>{th.fundstelle}</th>
                <th>{th.status}</th>
              </tr>
            </thead>
            <tbody>
              {auslesen.map((a) => {
                const r = a.ergebnis as GepruefteZahl | null;
                return (
                  <tr key={a.id}>
                    <td>
                      <Link href={`/import/dokumente/${a.dokument.id}`} className="text-teal-700 hover:underline">
                        {a.dokument.titel}
                      </Link>
                      <div className="text-xs text-slate-500">
                        {f.datumZeit(a.erstelltAm)} · {a.modell}
                      </div>
                    </td>
                    <td className="tabular-nums" data-sortwert={r?.status === "vorschlag" && e.typ !== "datum" ? r.wert : undefined}>
                      {a.status === "FEHLER" || !r ? (
                        <span className="text-red-700">{`${th.fehler}: ${a.fehler ?? "–"}`}</span>
                      ) : r.status === "vorschlag" ? (
                        <>
                          <strong>{zeige(e.typ, r.wert, f)}</strong>
                          {r.stichtag && <div className="text-xs text-slate-500">{`${th.stichtag}: ${f.datum(r.stichtag)}`}</div>}
                          {r.pruefung === "wertNichtImZitat" && <div className="text-xs text-amber-700">{th.wertNichtImZitat}</div>}
                          {r.hinweis && <div className="text-xs text-slate-500">{r.hinweis}</div>}
                        </>
                      ) : (
                        <span className="text-slate-600">
                          {th.verworfen}: {th.verwurf[r.grund]}
                          {r.hinweis && <span className="block text-xs text-slate-500">{r.hinweis}</span>}
                        </span>
                      )}
                      {r?.gekuerzt && <div className="text-xs text-amber-700">{th.gekuerzt}</div>}
                    </td>
                    <td className="text-xs">
                      {r?.status === "vorschlag" && (
                        <>
                          <div className="text-slate-500">{fuelle(th.seite, { seite: r.seite })}</div>
                          <q className="italic">{r.zitat}</q>
                        </>
                      )}
                    </td>
                    <td>
                      {a.uebernommenAm ? (
                        <Marke ton="gut">{fuelle(th.uebernommen, { datum: f.datumZeit(a.uebernommenAm), name: a.uebernommenVon ?? "–" })}</Marke>
                      ) : r?.status === "vorschlag" && schreiben && ki ? (
                        <Formular aktion={vorschlagUebernehmen.bind(null, a.id)} absenden={th.uebernehmen} />
                      ) : (
                        "–"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabelle>
        </Karte>
      )}
      {auslesen.length === 0 && hochladen && ki && !erfassung && (
        <Karte titel={th.vorschlaege}>
          <Leer>{th.keineVorschlaege}</Leer>
        </Karte>
      )}

      {schreiben && !erfassung && (
        <Karte titel={<span id="eingeben">{th.selbst}</span>}>
          <p className="mb-3 text-sm text-slate-600">{th.selbstHinweis}</p>
          <Formular aktion={selbstEingeben.bind(null, feld, ziel.id)} absenden={th.speichern}>
            <Felder>
              <Feld name="wert" label={feldName} typ={e.typ === "datum" ? "date" : "text"} inputMode={e.typ === "datum" ? undefined : "decimal"} pflicht />
              {e.mitStichtag && <Feld name="stichtag" label={th.stichtag} typ="date" pflicht hinweis={th.stichtagHinweis} />}
              {e.ziel.art === "saldo" && (
                <Auswahl
                  name="beleg"
                  label={th.belegart}
                  pflicht
                  optionen={(["BANKBESTAETIGUNG", "KONTOAUSZUG", "JAHRESABSCHLUSS", "SONSTIGE"] as const).map((b) => ({ wert: b, text: t.saldoQuellen[b] }))}
                />
              )}
            </Felder>
          </Formular>
        </Karte>
      )}
    </div>
  );
}
