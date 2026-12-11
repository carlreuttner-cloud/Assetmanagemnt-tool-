import Link from "next/link";
import { NutzungsartMarke } from "@/components/nutzungsart";
import { Karte, Leer, Tabelle, rechts } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import type { Kontext } from "@/lib/auth/kontext";
import { ladeLeerstandDaten } from "@/lib/daten/leerstand";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";

/** Investitionen je Mieteinheit: alle Kostenpositionen, die einer Einheit zugeordnet sind (direkt oder über eine Maßnahme). */
export async function InvestitionenJeEinheit({ kontext, filter }: { kontext: Kontext; filter: { g?: string; h?: string; kat?: string } }) {
  const t = texte(kontext.mandant.sprache);
  const f = formatierer(kontext.mandant);
  const tl = t.leerstaende;
  const daten = await ladeLeerstandDaten(kontext, { g: filter.g, h: filter.h }, "keine");
  const OHNE = "-";
  const passt = (k: string | null) => !filter.kat || (k || OHNE) === filter.kat;
  const gruppen = daten.einheiten
    .map((e) => ({ e, liste: (daten.investitionen.get(e.id) ?? []).filter((i) => passt(i.kategorie)) }))
    .filter((g) => g.liste.length > 0);
  return (
    <Karte titel={tl.nachEinheit}>
      <p className="mb-3 text-xs text-slate-500">{tl.nachEinheitHinweis}</p>
      {gruppen.length === 0 ? (
        <Leer>{tl.keineInvestitionen}</Leer>
      ) : (
        <Tabelle sortierbar={false}>
          <thead>
            <tr>
              <th>{tl.datum}</th>
              <th>{tl.beschreibung}</th>
              <th>{tl.massnahme}</th>
              <th>{tl.kategorie}</th>
              <th className={rechts}>{tl.betrag}</th>
            </tr>
          </thead>
          {gruppen.map(({ e, liste }) => {
            const summe = liste.reduce((s, i) => s.plus(i.betrag), dezimal(0));
            return (
              <tbody key={e.id} id={`e-${e.id}`}>
                <tr className="bg-slate-50">
                  <td colSpan={5} className="font-semibold text-slate-800">
                    <Link href={`/haeuser/${e.hausId}#einheiten`} className="hover:underline">
                      {e.haus} · {e.bezeichnung}
                    </Link>{" "}
                    <NutzungsartMarke art={e.art} t={t} /> <span className="text-xs font-normal text-slate-500">{f.flaeche(e.flaeche)}</span>
                  </td>
                </tr>
                {liste.map((i) => (
                  <tr key={i.id}>
                    <td className="whitespace-nowrap">{f.datum(i.datum)}</td>
                    <td>{i.beschreibung}</td>
                    <td>
                      {i.massnahme ? (
                        <Link href={`/investitionen/${i.massnahme.id}`} className="hover:underline">
                          {i.massnahme.bezeichnung}
                        </Link>
                      ) : (
                        "–"
                      )}
                    </td>
                    <td>{i.kategorie ?? <span className="text-slate-500">{t.listen.ohneKategorie}</span>}</td>
                    <td className={rechts}>{f.betrag(i.betrag)}</td>
                  </tr>
                ))}
                <tr className="font-medium">
                  <td colSpan={4}>
                    {fuelle(tl.summeEinheit, { einheit: e.bezeichnung })} ({liste.length})
                  </td>
                  <td className={rechts}>{f.betrag(summe)}</td>
                </tr>
              </tbody>
            );
          })}
        </Tabelle>
      )}
    </Karte>
  );
}
