import Link from "next/link";
import { Karte, Leer, Marke, Seitenkopf, Tabelle } from "@/components/ui";
import { texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { heute } from "@/lib/datum";
import { importFilter } from "@/lib/daten/importprotokoll";
import { erlaubt } from "@/lib/daten/portfolio";
import { formatierer } from "@/lib/format";
import { DatevImport } from "./datev-import";
import { ImportReiter } from "./import-reiter";
import { KontoauszugImport } from "./kontoauszug-import";
import { KreditImport } from "./kredit-import";
import { LeerstandImport } from "./leerstand-import";
import { MieterImport } from "./mieter-import";
import { datumFormat } from "@/lib/intl";

export default async function ImportSeite({ searchParams }: PageProps<"/import">) {
  const kontext = await pruefeZugriff("import");
  const t = texte(kontext.mandant.sprache);
  const ti = t.importe;
  const f = formatierer(kontext.mandant);
  const sp = await searchParams;
  const sicht = await sichtbarkeit(kontext);
  const schreiben = darf(kontext.rechte, "import", "schreiben");
  const kreditImport = schreiben && darf(kontext.rechte, "gesellschaften", "schreiben");
  const reiter = kreditImport && sp.art === "kredite" ? "kredite" : kreditImport && sp.art === "kontoauszuege" ? "kontoauszuege" : kreditImport && sp.art === "datev" ? "datev" : sp.art === "leerstand" ? "leerstand" : "mieter";
  const hausVorwahl = typeof sp.haus === "string" ? sp.haus : null;

  const [haeuser, kredite, gesellschaften] = await Promise.all([
    kontext.db.haus.findMany({ where: { id: erlaubt(sicht.hausIds) }, select: { id: true, bezeichnung: true }, orderBy: { bezeichnung: "asc" } }),
    kreditImport
      ? kontext.db.kredit.findMany({
          where: { gesellschaftId: erlaubt(sicht.gesellschaftIds) },
          select: { id: true, bezeichnung: true, kreditnummer: true, bank: true },
          orderBy: { bezeichnung: "asc" },
        })
      : Promise.resolve([]),
    kreditImport && reiter === "datev"
      ? kontext.db.gesellschaft.findMany({ where: { id: erlaubt(sicht.gesellschaftIds) }, select: { id: true, name: true }, orderBy: { name: "asc" } })
      : Promise.resolve([]),
  ]);
  // Letzte Importe (alle im Importprotokoll): Hausverwaltung sieht nur Importe ihrer Häuser, ohne Kreditimporte
  const verlauf = await kontext.db.importvorgang.findMany({
    where: importFilter(sicht),
    orderBy: { erstelltAm: "desc" },
    take: 10,
    include: {
      benutzer: { select: { name: true } },
      haus: { select: { bezeichnung: true } },
      kredit: { select: { bezeichnung: true } },
    },
  });
  const mandant = { waehrung: kontext.mandant.waehrung, sprache: kontext.mandant.sprache };

  return (
    <div className="max-w-6xl space-y-6">
      <Seitenkopf titel={ti.titel} beschreibung={kreditImport ? ti.beschreibung : ti.beschreibungMieter} />

      <ImportReiter kontext={kontext} t={t} aktiv={reiter} />

      {!schreiben ? (
        <Leer>{t.allgemein.nurLesen}</Leer>
      ) : reiter === "mieter" ? (
        <Karte titel={ti.mieterliste}>
          {haeuser.length === 0 ? (
            <Leer>{ti.keineHaeuser}</Leer>
          ) : (
            <MieterImport haeuser={haeuser} heute={heute()} mandant={mandant} hausVorwahl={hausVorwahl} />
          )}
        </Karte>
      ) : reiter === "leerstand" ? (
        <Karte titel={t.leerstandImport.titel}>
          {haeuser.length === 0 ? <Leer>{ti.keineHaeuser}</Leer> : <LeerstandImport mandant={mandant} />}
        </Karte>
      ) : reiter === "datev" ? (
        <Karte titel={t.datev.titel}>
          <DatevImport mandant={mandant} gesellschaften={gesellschaften} jahrVorwahl={Number(heute().slice(0, 4)) - 1} />
        </Karte>
      ) : reiter === "kontoauszuege" ? (
        <Karte titel={t.kontoauszuege.titel}>
          <KontoauszugImport
            mandant={mandant}
            kredite={kredite.map((k) => ({ id: k.id, text: [k.bezeichnung, k.kreditnummer, k.bank].filter(Boolean).join(" · ") }))}
          />
        </Karte>
      ) : (
        <Karte titel={ti.kreditbuchungen}>
          <KreditImport
            mandant={mandant}
            kredite={kredite.map((k) => ({ id: k.id, text: [k.bezeichnung, k.kreditnummer, k.bank].filter(Boolean).join(" · ") }))}
          />
        </Karte>
      )}

      <Karte
        titel={ti.letzteImporte}
        aktionen={
          <Link href="/importe" className="text-sm text-sky-700 underline">
            {t.importprotokoll.zumProtokoll}
          </Link>
        }
      >
        {verlauf.length === 0 ? (
          <Leer>{ti.keinVerlauf}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{ti.zeitpunkt}</th>
                <th>{ti.art}</th>
                <th>{ti.ziel}</th>
                <th>{ti.datei}</th>
                <th>{ti.benutzer}</th>
                <th>{ti.ergebnis}</th>
              </tr>
            </thead>
            <tbody>
              {verlauf.map((v) => {
                const zahlen = (v.ergebnis ?? {}) as Record<string, number>;
                const namen: Record<string, string> = { ...t.importprotokoll.ergebnisse, ...ti.aktionen, dublette: ti.dublette, ...t.leerstandImport.ergebnis, ...t.datev.ergebnis };
                return (
                  <tr key={v.id}>
                    <td className="whitespace-nowrap">
                      <Link href={`/importe/${v.id}`} className="text-sky-700 underline">
                        {datumFormat(f.sprache, { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" }).format(v.erstelltAm)}
                      </Link>
                    </td>
                    <td>{t.importprotokoll.arten[v.art]}</td>
                    <td>{v.haus?.bezeichnung ?? v.kredit?.bezeichnung ?? "–"}</td>
                    <td className="max-w-xs truncate">{v.dateiname}</td>
                    <td>{v.benutzer?.name ?? "–"}</td>
                    <td className="space-x-1">
                      {Object.entries(zahlen)
                        .filter(([, n]) => n > 0)
                        .map(([k, n]) => (
                          <Marke key={k}>
                            {n} {namen[k] ?? k}
                          </Marke>
                        ))}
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
