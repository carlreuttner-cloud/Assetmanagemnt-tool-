import Link from "next/link";
import { Formular } from "@/components/formular";
import { Begriff } from "@/components/herleitung";
import { Auswahl, Feld, Felder, Karte, Leer, Marke, Tabelle } from "@/components/ui";
import { fuelle, type Texte } from "@/i18n";
import type { Kontext } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { ladeVersicherungen } from "@/lib/daten/versicherungen";
import type { Formatierer } from "@/lib/format";
import { VERSICHERUNG_ARTEN } from "@/lib/versicherung";
import { auflageLoeschen, auflageSpeichern } from "./aktionen";

/**
 * Karte „Versicherungsauflagen“ auf der Kreditseite: welche Versicherungen der Kreditvertrag verlangt
 * und ob für jedes belastete Haus eine laufende Police mit Sicherungsschein und Nachweis besteht.
 */
export async function VersicherungsauflagenKarte({ kontext, kreditId, t, f }: { kontext: Kontext; kreditId: string; t: Texte; f: Formatierer }) {
  const tv = t.versicherungen;
  const ta = tv.auflage;
  const daten = await ladeVersicherungen(kontext);
  const schreiben = darf(kontext.rechte, "gesellschaften", "schreiben");
  const policenSehen = darf(kontext.rechte, "haeuser");
  const auflagenRoh = await kontext.db.versicherungsauflage.findMany({ where: { kreditId }, orderBy: { art: "asc" } });
  const pruefungen = daten.kreditAuflagen.find((k) => k.kredit.id === kreditId)?.pruefungen ?? [];
  const hausName = new Map(daten.haeuser.map((h) => [h.id, h.bezeichnung]));
  const intervalle = ["3", "6", "12", "24"].map((m) => ({ wert: m, text: fuelle(tv.monate, { anzahl: m }) }));
  const jaNein = [
    { wert: "ja", text: t.allgemein.ja },
    { wert: "nein", text: t.allgemein.nein },
  ];

  return (
    <Karte titel={<span id="versicherungsauflagen"><Begriff k="Versicherungsauflage" t={t}>{ta.titel}</Begriff></span>}>
      <p className="mb-3 text-sm text-slate-600">{ta.hinweis}</p>
      {auflagenRoh.length === 0 ? (
        <Leer>{ta.keine}</Leer>
      ) : (
        <Tabelle>
          <thead>
            <tr>
              <th>{ta.art}</th>
              <th>{ta.sicherungsschein}</th>
              <th>{ta.intervall}</th>
              <th>{tv.spalten.haus}</th>
              <th>{tv.spalten.ergebnis}</th>
              <th>{tv.spalten.naechsterNachweis}</th>
              <th>{ta.quelle}</th>
              {schreiben && <th />}
            </tr>
          </thead>
          <tbody>
            {auflagenRoh.flatMap((a) => {
              const eigene = pruefungen.filter((p) => p.auflage.id === a.id);
              const zeilen = eigene.length ? eigene : [null];
              return zeilen.map((p, i) => (
                <tr key={`${a.id}-${p?.hausId ?? "x"}`} data-auflage={a.art} data-auflage-ergebnis={p ? (p.mangel.length ? "mangel" : "ok") : "ohneHaus"}>
                  <td>{i === 0 ? tv.arten[a.art] : ""}</td>
                  <td>{i === 0 ? (a.sicherungsscheinErforderlich ? t.allgemein.ja : t.allgemein.nein) : ""}</td>
                  <td>{i === 0 ? (a.nachweisIntervallMonate ? fuelle(tv.monate, { anzahl: a.nachweisIntervallMonate }) : "–") : ""}</td>
                  <td>{p ? (policenSehen ? <Link href={`/versicherungen?h=${p.hausId}`} className="hover:underline">{hausName.get(p.hausId)}</Link> : hausName.get(p.hausId)) : "–"}</td>
                  <td>
                    {p ? (
                      p.mangel.length === 0 ? (
                        <Marke ton="gut">✓ {ta.erfuellt}</Marke>
                      ) : (
                        <span className="flex flex-wrap gap-1">
                          {p.mangel.map((m) => (
                            <Marke key={m} ton={m === "keinePolice" ? "schlecht" : "warnung"}>
                              {m === "nachweisFehlt" && p.letzterTermin ? fuelle(tv.maengel.nachweisFehltSeit, { datum: f.datum(p.letzterTermin) }) : tv.maengel[m]}
                            </Marke>
                          ))}
                        </span>
                      )
                    ) : (
                      "–"
                    )}
                  </td>
                  <td data-sortwert={p?.naechsterTermin ?? ""}>{p?.naechsterTermin ? f.datum(p.naechsterTermin) : <span className="text-xs text-slate-500">{tv.keineTermine}</span>}</td>
                  <td className="text-xs">{i === 0 ? (a.quelle ?? <span className="text-slate-500">{tv.quelleUnbekannt}</span>) : ""}</td>
                  {schreiben && <td className="text-right">{i === 0 && <Formular aktion={auflageLoeschen.bind(null, a.id)} absenden={ta.loeschen} art="sekundaer" bestaetigen={t.allgemein.loeschenBestaetigen} inline />}</td>}
                </tr>
              ));
            })}
          </tbody>
        </Tabelle>
      )}
      {schreiben && (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-medium text-slate-700">{ta.speichern}</summary>
          <div className="mt-3">
            <Formular aktion={auflageSpeichern.bind(null, kreditId)} absenden={ta.speichern}>
              <Felder>
                <Auswahl name="art" label={ta.art} pflicht wert="WOHNGEBAEUDE" optionen={VERSICHERUNG_ARTEN.map((a) => ({ wert: a, text: tv.arten[a] }))} />
                <Auswahl name="sicherungsscheinErforderlich" label={ta.sicherungsschein} wert="ja" optionen={jaNein} />
                <Feld name="nachweisErsterTermin" label={ta.erster} typ="date" />
                <Auswahl name="nachweisIntervallMonate" label={ta.intervall} optionen={intervalle} leerText="–" />
                <Feld name="quelle" label={ta.quelle} hinweis={tv.quelleHinweis} />
                <Feld name="notiz" label={ta.notiz} />
              </Felder>
            </Formular>
          </div>
        </details>
      )}
    </Karte>
  );
}
