import { AuswahlFilter, FilterZeile } from "@/components/auswahl-filter";
import { Leer, Marke, Seitenkopf, Tabelle } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { protokollZeilen } from "@/lib/protokoll";
import { einParam } from "@/lib/filter";
import { formatierer } from "@/lib/format";

const ANZAHL = 300;

/**
 * Änderungsprotokoll (Grundregel 3): jede Änderung mit altem und neuem Wert, Zeitpunkt und Benutzer.
 * Die Einträge schreibt der mandantenfähige Datenbankzugriff automatisch (src/lib/db/mandant.ts).
 * Nur mit Recht „Benutzerverwaltung“, weil das Protokoll Werte aller Datensätze enthält.
 */
export default async function AenderungenSeite({ searchParams }: PageProps<"/aenderungen">) {
  const kontext = await pruefeZugriff("benutzerverwaltung");
  const t = texte(kontext.mandant.sprache);
  const f = formatierer(kontext.mandant);
  const tp = t.protokoll;
  const sp = await searchParams;
  const tabelle = einParam(sp.tabelle);
  const datensatz = einParam(sp.datensatz);

  const [eintraege, tabellen] = await Promise.all([
    kontext.db.aenderungsprotokoll.findMany({
      where: { tabelle, datensatzId: datensatz },
      orderBy: { zeitpunkt: "desc" },
      take: ANZAHL,
      include: { benutzer: { select: { name: true } } },
    }),
    kontext.db.aenderungsprotokoll.findMany({ distinct: ["tabelle"], select: { tabelle: true }, orderBy: { tabelle: "asc" } }),
  ]);
  const href = (tab?: string) => {
    const p = new URLSearchParams();
    if (tab) p.set("tabelle", tab);
    return `/aenderungen${p.size ? `?${p}` : ""}`;
  };

  return (
    <div className="space-y-6">
      <Seitenkopf titel={tp.titel} beschreibung={tp.beschreibung} />
      <FilterZeile>
        <AuswahlFilter
          name="tabelle"
          label={tp.tabelle}
          optionen={[{ href: href(), text: tp.alle, aktiv: !tabelle }, ...tabellen.map((x) => ({ href: href(x.tabelle), text: x.tabelle, aktiv: tabelle === x.tabelle }))]}
        />
      </FilterZeile>
      <div className="rounded-xl border border-slate-200 bg-white">
        {eintraege.length === 0 ? (
          <div className="px-5">
            <Leer>{tp.keine}</Leer>
          </div>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tp.zeitpunkt}</th>
                <th>{tp.benutzer}</th>
                <th>{tp.tabelle}</th>
                <th>{tp.aktion}</th>
                <th>{tp.feld}</th>
                <th>{tp.alt}</th>
                <th>{tp.neu}</th>
              </tr>
            </thead>
            <tbody>
              {eintraege.flatMap((e) =>
                protokollZeilen(e.aktion, e.alteWerte, e.neueWerte).map((z, i) => (
                  <tr key={`${e.id}-${i}`} data-protokoll-zeile>
                    <td className="whitespace-nowrap" data-sortwert={e.zeitpunkt.toISOString()}>
                      {f.datumZeit(e.zeitpunkt)}
                    </td>
                    <td>{e.benutzer?.name ?? tp.system}</td>
                    <td>
                      <a href={`/aenderungen?tabelle=${encodeURIComponent(e.tabelle)}&datensatz=${encodeURIComponent(e.datensatzId)}`} className="hover:underline" title={e.datensatzId}>
                        {e.tabelle}
                      </a>
                    </td>
                    <td>
                      <Marke ton={e.aktion === "GELOESCHT" ? "schlecht" : e.aktion === "ERSTELLT" ? "gut" : "neutral"}>{tp.aktionen[e.aktion]}</Marke>
                    </td>
                    <td className="font-mono text-xs">{z.feld}</td>
                    <td className="max-w-xs break-words text-slate-500">{z.alt ?? t.allgemein.leer}</td>
                    <td className="max-w-xs break-words">{z.neu ?? t.allgemein.leer}</td>
                  </tr>
                )),
              )}
            </tbody>
          </Tabelle>
        )}
      </div>
      {eintraege.length === ANZAHL && <p className="text-xs text-slate-500">{fuelle(tp.mehr, { anzahl: ANZAHL })}</p>}
    </div>
  );
}
