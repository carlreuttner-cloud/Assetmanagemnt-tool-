import Link from "next/link";
import { AuswahlFilter, FilterZeile } from "@/components/auswahl-filter";
import { Kachel, Kacheln, Karte, Leer, Marke, Seitenkopf, Tabelle, rechts, type Ton } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { ladeFehlendeDaten } from "@/lib/daten/fehlende-daten";
import { hilfeEintrag, hilfePfad } from "@/lib/datenhilfe";
import { jeGesellschaft, stufe, weitereStufe } from "@/lib/fehlende-daten";

const TON: Record<ReturnType<typeof stufe>, Ton> = { hoch: "schlecht", mittel: "warnung", gering: "neutral" };

/**
 * Übersicht „Fehlende Daten“ (Teil 3): alle fehlenden Ausgangswerte je Gesellschaft und Haus,
 * wichtigste zuerst, mit derselben Hilfe wie am Wert (zentrale Tabelle DATENHILFE).
 */
export default async function FehlendeDatenPage({ searchParams }: PageProps<"/fehlende-daten">) {
  const kontext = await pruefeZugriff("uebersicht");
  const t = texte(kontext.mandant.sprache);
  const th = t.datenhilfe;
  const tf = t.fehlendeDaten;
  const sp = await searchParams;
  const g = typeof sp.g === "string" ? sp.g : undefined;
  const h = typeof sp.h === "string" ? sp.h : undefined;
  const stichtag = ansichtStichtag(kontext);
  const alle = await ladeFehlendeDaten(kontext, stichtag, {}, { weitere: true });
  const liste = alle.liste.filter((w) => (!g || w.gesellschaftId === g) && (!h || w.hausId === h));
  const weitere = alle.weitere.filter((w) => (!g || w.gesellschaftId === g) && (!h || w.hausId === h));
  const zaehler = jeGesellschaft(alle.liste);
  const weitereJe = new Map<string, number>();
  for (const w of alle.weitere) weitereJe.set(w.gesellschaftId, (weitereJe.get(w.gesellschaftId) ?? 0) + 1);
  const anzahl = (s: ReturnType<typeof stufe>) => liste.filter((w) => stufe(w.feld) === s).length + weitere.filter((w) => weitereStufe(w.art) === s).length;
  const tw = tf.weitere;
  const href = (gg?: string, hh?: string) => {
    const q = new URLSearchParams();
    if (gg) q.set("g", gg);
    if (hh) q.set("h", hh);
    const s = q.toString();
    return `/fehlende-daten${s ? `?${s}` : ""}`;
  };
  const gesellschaftIds = [...new Set([...zaehler.keys(), ...weitereJe.keys()])].sort((a, b) => (alle.gesellschaften.get(a) ?? "").localeCompare(alle.gesellschaften.get(b) ?? "", "de"));
  const hausIds = [...new Set([...alle.liste, ...alle.weitere].filter((w) => !g || w.gesellschaftId === g).flatMap((w) => (w.hausId ? [w.hausId] : [])))].sort((a, b) =>
    (alle.haeuser.get(a) ?? "").localeCompare(alle.haeuser.get(b) ?? "", "de"),
  );
  const schreiben = (feld: Parameters<typeof hilfeEintrag>[0]) => darf(kontext.rechte, hilfeEintrag(feld).bereich, "schreiben");

  return (
    <div className="space-y-6">
      <Seitenkopf titel={tf.titel} beschreibung={tf.beschreibung} />

      <Kacheln>
        <Kachel
          titel={tf.gesamt}
          wert={liste.length + weitere.length}
          unter={`${fuelle(tf.gesamtHinweis, { werte: liste.length, weitere: weitere.length })} · ${fuelle(tf.stand, { datum: stichtag.split("-").reverse().join(".") })}`}
        />
        <Kachel titel={tf.stufen.hoch} wert={anzahl("hoch")} ton={anzahl("hoch") > 0 ? "schlecht" : "gut"} unter={tf.stufenHinweis.hoch} />
        <Kachel titel={tf.stufen.mittel} wert={anzahl("mittel")} ton={anzahl("mittel") > 0 ? "warnung" : undefined} unter={tf.stufenHinweis.mittel} />
        <Kachel titel={tf.stufen.gering} wert={anzahl("gering")} unter={tf.stufenHinweis.gering} />
      </Kacheln>

      <FilterZeile>
        <AuswahlFilter
          name="g"
          label={t.navigation.gesellschaften}
          optionen={[{ href: href(), text: tf.alle, aktiv: !g }, ...gesellschaftIds.map((id) => ({ href: href(id), text: alle.gesellschaften.get(id) ?? id, aktiv: g === id }))]}
        />
        <AuswahlFilter
          name="h"
          label={t.navigation.haeuser}
          optionen={[{ href: href(g), text: tf.alle, aktiv: !h }, ...hausIds.map((id) => ({ href: href(g, id), text: alle.haeuser.get(id) ?? id, aktiv: h === id }))]}
        />
      </FilterZeile>

      {!g && !h && gesellschaftIds.length > 0 && (
        <Karte titel={tf.jeGesellschaft}>
          <Tabelle>
            <thead>
              <tr>
                <th>{tf.gesellschaft}</th>
                <th className={rechts}>{tf.anzahl}</th>
                <th className={rechts}>{tf.stufen.hoch}</th>
                <th>{tf.wichtigste}</th>
              </tr>
            </thead>
            <tbody>
              {gesellschaftIds.map((id) => {
                const z = zaehler.get(id);
                const w = alle.weitere.find((x) => x.gesellschaftId === id);
                return (
                  <tr key={id}>
                    <td>
                      <Link href={href(id)} className="text-teal-700 hover:underline">
                        {alle.gesellschaften.get(id) ?? id}
                      </Link>
                    </td>
                    <td className={rechts}>{(z?.anzahl ?? 0) + (weitereJe.get(id) ?? 0)}</td>
                    <td className={rechts}>{z?.hoch ?? 0}</td>
                    <td>{z ? `${th.felder[z.wichtigste.feld]} · ${z.wichtigste.objektName}` : w ? `${fuelle(tw.arten[w.art], { was: w.was ?? "" })} · ${w.objektName}` : "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </Tabelle>
        </Karte>
      )}

      <Karte titel={tw.titel}>
        <p className="mb-3 text-xs text-slate-500">{tw.hinweis}</p>
        {weitere.length === 0 ? (
          <Leer>{tf.keine}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tf.wichtigkeit}</th>
                <th>{tw.was}</th>
                <th>{th.objekt}</th>
                <th>{tf.gesellschaft}</th>
                <th>{tw.woher}</th>
                <th>{tw.folge}</th>
                <th>{tf.aktion}</th>
              </tr>
            </thead>
            <tbody>
              {weitere.map((w) => {
                const s = weitereStufe(w.art);
                return (
                  <tr key={`${w.art}:${w.was ?? ""}:${w.objektId}`} data-fehlt-weitere={w.art}>
                    <td data-sortwert={s === "hoch" ? 3 : s === "mittel" ? 2 : 1}>
                      <Marke ton={TON[s]}>{tf.stufen[s]}</Marke>
                    </td>
                    <td>{fuelle(tw.arten[w.art], { was: w.was ?? "" })}</td>
                    <td>{w.objektName}</td>
                    <td>{alle.gesellschaften.get(w.gesellschaftId) ?? "–"}</td>
                    <td className="text-xs">{tw.quellen[w.art]}</td>
                    <td className="text-xs">{tw.folgen[w.art]}</td>
                    <td className="whitespace-nowrap text-xs">
                      <Link href={w.href} className="text-teal-700 hover:underline">
                        {tw.oeffnen}
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabelle>
        )}
      </Karte>

      <Karte titel={tf.liste}>
        {liste.length === 0 ? (
          <Leer>{tf.keine}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tf.wichtigkeit}</th>
                <th>{th.wert}</th>
                <th>{th.objekt}</th>
                <th>{tf.gesellschaft}</th>
                <th>{th.ausDokumenten}</th>
                <th>{th.inhaber}</th>
                <th>{th.blockiert}</th>
                <th>{tf.aktion}</th>
              </tr>
            </thead>
            <tbody>
              {liste.map((w) => {
                const e = hilfeEintrag(w.feld);
                const s = stufe(w.feld);
                return (
                  <tr key={`${w.feld}:${w.objektId}`} data-fehlt={w.feld}>
                    <td data-sortwert={w.rang}>
                      <Marke ton={TON[s]}>{tf.stufen[s]}</Marke>
                    </td>
                    <td>{th.felder[w.feld]}</td>
                    <td>{w.objektName}</td>
                    <td>{alle.gesellschaften.get(w.gesellschaftId) ?? "–"}</td>
                    <td className="text-xs">{e.dokumente.map((d) => th.dokumente[d]).join(", ")}</td>
                    <td className="text-xs">{e.inhaber.map((i) => th.inhaberArten[i]).join(", ")}</td>
                    <td className="text-xs">{e.blockiert.map((k) => th.kennzahlen[k]).join(", ")}</td>
                    <td className="whitespace-nowrap text-xs">
                      {schreiben(w.feld) ? (
                        <>
                          <Link href={hilfePfad({ feld: w.feld, id: w.objektId }, "hochladen")} className="text-teal-700 hover:underline">
                            {th.hochladen}
                          </Link>
                          <br />
                          <Link href={hilfePfad({ feld: w.feld, id: w.objektId }, "eingeben")} className="text-teal-700 hover:underline">
                            {e.ziel.art === "erfassung" ? th.zurErfassung : th.selbst}
                          </Link>
                        </>
                      ) : (
                        <Link href={hilfePfad({ feld: w.feld, id: w.objektId })} className="text-teal-700 hover:underline">
                          {th.titel}
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabelle>
        )}
      </Karte>
    </div>
  );
}
