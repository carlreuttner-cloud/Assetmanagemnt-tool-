import Link from "next/link";
import { Seitennavigation } from "@/components/seitennavigation";
import { Auswahl, Feld, Karte, Leer, Marke, Seitenkopf, Tabelle, knopfKlasse } from "@/components/ui";
import { texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { alsDbDatum, istIsoDatum, plusTage } from "@/lib/datum";
import { importFilter, IMPORT_ARTEN, IMPORT_QUELLEN, IMPORT_STATUS, statusTon } from "@/lib/daten/importprotokoll";
import { erlaubt } from "@/lib/daten/portfolio";
import { formatierer } from "@/lib/format";
import { datumFormat } from "@/lib/intl";
import { seitenweise } from "@/lib/seiten";

const ein = (w: string | string[] | undefined) => (typeof w === "string" ? w : "");

/** Importprotokoll: alle Importvorgänge aller Arten und Wege, mit Filtern und ohne Obergrenze (seitenweise). */
export default async function ImportprotokollSeite({ searchParams }: PageProps<"/importe">) {
  const kontext = await pruefeZugriff("import");
  const t = texte(kontext.mandant.sprache);
  const tp = t.importprotokoll;
  const f = formatierer(kontext.mandant);
  const sp = await searchParams;
  const sicht = await sichtbarkeit(kontext);

  const art = IMPORT_ARTEN.find((a) => a === ein(sp.art)) ?? null;
  const quelle = IMPORT_QUELLEN.find((q) => q === ein(sp.quelle)) ?? null;
  const status = IMPORT_STATUS.find((s) => s === ein(sp.status)) ?? null;
  const automatisch = ein(sp.automatisch) === "ja" ? true : ein(sp.automatisch) === "nein" ? false : null;
  const von = istIsoDatum(ein(sp.von)) ? ein(sp.von) : null;
  const bis = istIsoDatum(ein(sp.bis)) ? ein(sp.bis) : null;
  const hausId = ein(sp.haus) || null;
  const gesellschaftId = ein(sp.gesellschaft) || null;

  const [haeuser, gesellschaften, vorgaenge] = await Promise.all([
    kontext.db.haus.findMany({ where: { id: erlaubt(sicht.hausIds) }, select: { id: true, bezeichnung: true }, orderBy: { bezeichnung: "asc" } }),
    kontext.db.gesellschaft.findMany({ where: { id: erlaubt(sicht.gesellschaftIds) }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    kontext.db.importvorgang.findMany({
      where: {
        AND: [
          importFilter(sicht),
          art ? { art } : {},
          quelle ? { quelle } : {},
          status ? { status } : {},
          automatisch === null ? {} : { automatisch },
          hausId ? { hausId } : {},
          gesellschaftId ? { OR: [{ gesellschaftId }, { haus: { gesellschaftId } }, { kredit: { gesellschaftId } }] } : {},
          von ? { erstelltAm: { gte: alsDbDatum(von) } } : {},
          bis ? { erstelltAm: { lt: alsDbDatum(plusTage(bis, 1)) } } : {},
        ],
      },
      orderBy: { erstelltAm: "desc" },
      select: {
        id: true,
        art: true,
        quelle: true,
        status: true,
        automatisch: true,
        dateiname: true,
        erstelltAm: true,
        rueckgaengigAm: true,
        zusammenfassung: true,
        benutzer: { select: { name: true } },
        haus: { select: { bezeichnung: true } },
        kredit: { select: { bezeichnung: true } },
        gesellschaft: { select: { name: true } },
      },
    }),
  ]);

  const zeit = datumFormat(f.sprache, { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" });
  const ziel = (v: (typeof vorgaenge)[number]) => v.haus?.bezeichnung ?? v.kredit?.bezeichnung ?? v.gesellschaft?.name ?? null;
  const seite = seitenweise(vorgaenge, sp, [
    (v) => v.erstelltAm.toISOString(),
    (v) => tp.arten[v.art],
    (v) => tp.quellen[v.quelle],
    (v) => ziel(v),
    (v) => v.dateiname,
    (v) => v.benutzer?.name ?? null,
    (v) => tp.status[v.status],
    (v) => v.zusammenfassung,
  ]);
  const aktiv = [art, quelle, status, automatisch, von, bis, hausId, gesellschaftId].some((x) => x !== null);

  return (
    <div className="max-w-7xl space-y-6">
      <Seitenkopf titel={tp.titel} beschreibung={t.seiten.importprotokoll} />
      <Karte titel={tp.filter}>
        <form method="get" className="grid gap-3 sm:grid-cols-4">
          <Auswahl name="art" label={tp.art} wert={art} leerText={tp.alle} optionen={IMPORT_ARTEN.map((a) => ({ wert: a, text: tp.arten[a] }))} />
          <Auswahl name="quelle" label={tp.quelle} wert={quelle} leerText={tp.alle} optionen={IMPORT_QUELLEN.map((q) => ({ wert: q, text: tp.quellen[q] }))} />
          <Auswahl name="status" label={tp.statusSpalte} wert={status} leerText={tp.alle} optionen={IMPORT_STATUS.map((s) => ({ wert: s, text: tp.status[s] }))} />
          <Auswahl
            name="automatisch"
            label={tp.automatisch}
            wert={automatisch === null ? null : automatisch ? "ja" : "nein"}
            leerText={tp.alle}
            optionen={[
              { wert: "ja", text: tp.automatischJa },
              { wert: "nein", text: tp.automatischNein },
            ]}
          />
          <Auswahl name="haus" label={tp.haus} wert={hausId} leerText={tp.alle} optionen={haeuser.map((h) => ({ wert: h.id, text: h.bezeichnung }))} />
          <Auswahl name="gesellschaft" label={tp.gesellschaft} wert={gesellschaftId} leerText={tp.alle} optionen={gesellschaften.map((g) => ({ wert: g.id, text: g.name }))} />
          <Feld name="von" label={tp.von} typ="date" wert={von} />
          <Feld name="bis" label={tp.bis} typ="date" wert={bis} />
          <div className="flex items-end gap-3 sm:col-span-4">
            <button type="submit" className={knopfKlasse("primaer")}>
              {tp.filtern}
            </button>
            {aktiv && (
              <Link href="/importe" className="text-sm text-slate-700 underline">
                {tp.filterZuruecksetzen}
              </Link>
            )}
          </div>
        </form>
      </Karte>

      <Karte titel={`${tp.vorgaenge} (${seite.gesamt})`}>
        {seite.gesamt === 0 ? (
          <Leer aktionen={[{ href: "/import", text: tp.zumImport }]}>{aktiv ? tp.keineTreffer : tp.keineImporte}</Leer>
        ) : (
          <>
            <Tabelle seite={seite}>
              <thead>
                <tr>
                  <th>{tp.zeitpunkt}</th>
                  <th>{tp.art}</th>
                  <th>{tp.quelle}</th>
                  <th>{tp.ziel}</th>
                  <th>{tp.datei}</th>
                  <th>{tp.benutzer}</th>
                  <th>{tp.statusSpalte}</th>
                  <th>{tp.ergebnis}</th>
                </tr>
              </thead>
              <tbody>
                {seite.zeilen.map((v) => (
                  <tr key={v.id}>
                    <td className="whitespace-nowrap" data-sortwert={v.erstelltAm.toISOString()}>
                      <Link href={`/importe/${v.id}`} className="text-sky-700 underline">
                        {zeit.format(v.erstelltAm)}
                      </Link>
                    </td>
                    <td>{tp.arten[v.art]}</td>
                    <td>
                      {tp.quellen[v.quelle]}
                      {v.automatisch && (
                        <>
                          {" "}
                          <Marke ton="neutral">{tp.automatischMarke}</Marke>
                        </>
                      )}
                    </td>
                    <td>{ziel(v) ?? "–"}</td>
                    <td className="max-w-xs truncate" title={v.dateiname}>
                      {v.dateiname}
                    </td>
                    <td>{v.benutzer?.name ?? tp.system}</td>
                    <td>
                      <Marke ton={statusTon(v.status, v.rueckgaengigAm)}>{v.rueckgaengigAm ? tp.rueckgaengigGemacht : tp.status[v.status]}</Marke>
                    </td>
                    <td className="text-sm">{v.zusammenfassung ?? "–"}</td>
                  </tr>
                ))}
              </tbody>
            </Tabelle>
            <Seitennavigation seite={seite} pfad="/importe" sp={sp} t={t} f={f} />
          </>
        )}
      </Karte>
    </div>
  );
}
