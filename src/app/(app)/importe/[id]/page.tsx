import Link from "next/link";
import { notFound } from "next/navigation";
import { Seitennavigation } from "@/components/seitennavigation";
import { Karte, Leer, Marke, Seitenkopf, Tabelle } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { anzeigeWert, importFilter, kurzWert, rueckgaengigRechte, statusTon, TECHNISCHE_FELDER } from "@/lib/daten/importprotokoll";
import { planeImportRueckgaengig } from "@/lib/daten/rueckgaengig";
import { formatierer } from "@/lib/format";
import { datumFormat } from "@/lib/intl";
import { seitenweise } from "@/lib/seiten";
import { RueckgaengigFormular } from "./rueckgaengig-formular";

type Zeile = { nr: number; tabelle: string; datensatzId: string; aktion: "ERSTELLT" | "GEAENDERT" | "GELOESCHT"; feld: string | null; alt: string; neu: string; fundstelle: string | null };

/** Detailseite eines Imports: Originaldatei, Zusammenfassung, alle Einzeländerungen alt → neu und „Rückgängig“. */
export default async function ImportDetailSeite({ params, searchParams }: PageProps<"/importe/[id]">) {
  const kontext = await pruefeZugriff("import");
  const { id } = await params;
  const sp = await searchParams;
  const t = texte(kontext.mandant.sprache);
  const tp = t.importprotokoll;
  const f = formatierer(kontext.mandant);
  const sicht = await sichtbarkeit(kontext);
  const v = await kontext.db.importvorgang.findFirst({
    where: { AND: [{ id }, importFilter(sicht)] },
    include: {
      benutzer: { select: { name: true } },
      haus: { select: { id: true, bezeichnung: true } },
      kredit: { select: { id: true, bezeichnung: true } },
      gesellschaft: { select: { id: true, name: true } },
      dokument: { select: { id: true, titel: true, dateiname: true } },
      eingang: { select: { id: true, dateiname: true } },
      rueckgaengigVon: { select: { id: true, erstelltAm: true } },
      rueckgaengigDurch: { select: { id: true, erstelltAm: true } },
    },
  });
  if (!v) notFound();
  const zeit = datumFormat(f.sprache, { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" });
  const ausblenden = !kontext.rechte.hausverwaltungsdetails;
  const zeige = (tabelle: string, feld: string, w: unknown) => {
    const k = kurzWert(anzeigeWert(tabelle, feld, w, ausblenden));
    if (/^\d{4}-\d{2}-\d{2}$/.test(k)) return f.datum(k);
    return k;
  };

  const eintraege = await kontext.db.aenderungsprotokoll.findMany({
    where: { importvorgangId: v.id },
    orderBy: [{ importReihenfolge: "asc" }, { zeitpunkt: "asc" }],
    select: { tabelle: true, datensatzId: true, aktion: true, alteWerte: true, neueWerte: true, fundstelle: true, importReihenfolge: true },
  });
  const zeilen: Zeile[] = [];
  for (const e of eintraege) {
    if (e.tabelle === "Importvorgang") continue;
    const alt = (e.alteWerte ?? {}) as Record<string, unknown>;
    const neu = (e.neueWerte ?? {}) as Record<string, unknown>;
    const basis = { nr: e.importReihenfolge ?? 0, tabelle: e.tabelle, datensatzId: e.datensatzId, aktion: e.aktion, fundstelle: e.fundstelle };
    if (e.aktion === "GEAENDERT") {
      for (const feld of Object.keys({ ...alt, ...neu })) {
        if (TECHNISCHE_FELDER.has(feld) || JSON.stringify(alt[feld] ?? null) === JSON.stringify(neu[feld] ?? null)) continue;
        zeilen.push({ ...basis, feld, alt: zeige(e.tabelle, feld, alt[feld]), neu: zeige(e.tabelle, feld, neu[feld]) });
      }
    } else {
      const werte = e.aktion === "ERSTELLT" ? neu : alt;
      const kurz = Object.entries(werte)
        .filter(([k, w]) => !TECHNISCHE_FELDER.has(k) && !k.endsWith("Id") && w !== null && w !== "" && w !== false)
        .slice(0, 5)
        .map(([k, w]) => `${k}: ${zeige(e.tabelle, k, w)}`)
        .join(" · ");
      zeilen.push({ ...basis, feld: null, alt: e.aktion === "GELOESCHT" ? kurz : "–", neu: e.aktion === "ERSTELLT" ? kurz : "–" });
    }
  }
  const seite = seitenweise(zeilen, sp, [(z) => String(z.nr).padStart(8, "0"), (z) => tp.tabellen[z.tabelle as keyof typeof tp.tabellen] ?? z.tabelle, (z) => tp.aktionen[z.aktion], (z) => z.feld, (z) => z.alt, (z) => z.neu, (z) => z.fundstelle]);

  const rechte = rueckgaengigRechte(v.art, eintraege.map((e) => e.tabelle));
  const darfRueckgaengig = darf(kontext.rechte, "import", "schreiben") && rechte.every((b) => darf(kontext.rechte, b, "schreiben")) && !kontext.standZum;
  const plan = darfRueckgaengig ? await planeImportRueckgaengig(kontext, v.id) : null;
  const ziel = v.haus
    ? { href: `/haeuser/${v.haus.id}`, text: v.haus.bezeichnung }
    : v.kredit
      ? { href: `/gesellschaften/kredite/${v.kredit.id}`, text: v.kredit.bezeichnung }
      : v.gesellschaft
        ? { href: `/gesellschaften/${v.gesellschaft.id}`, text: v.gesellschaft.name }
        : null;

  return (
    <div className="max-w-7xl space-y-6">
      <Seitenkopf titel={`${tp.arten[v.art]} · ${v.dateiname}`} zurueck={{ href: "/importe", text: tp.titel }} beschreibung={v.zusammenfassung ?? undefined} />
      <Karte titel={tp.ueberblick}>
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-slate-500">{tp.zeitpunkt}</dt>
            <dd>{zeit.format(v.erstelltAm)}</dd>
          </div>
          <div>
            <dt className="text-slate-500">{tp.benutzer}</dt>
            <dd>{v.benutzer?.name ?? tp.system}</dd>
          </div>
          <div>
            <dt className="text-slate-500">{tp.quelle}</dt>
            <dd>
              {tp.quellen[v.quelle]} {v.automatisch && <Marke ton="neutral">{tp.automatischMarke}</Marke>}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">{tp.statusSpalte}</dt>
            <dd>
              <Marke ton={statusTon(v.status, v.rueckgaengigAm)}>{v.rueckgaengigAm ? tp.rueckgaengigGemacht : tp.status[v.status]}</Marke>
              {v.rueckgaengigDurch && (
                <>
                  {" "}
                  <Link href={`/importe/${v.rueckgaengigDurch.id}`} className="text-sky-700 underline">
                    {fuelle(tp.rueckgaengigAm, { zeit: zeit.format(v.rueckgaengigDurch.erstelltAm) })}
                  </Link>
                </>
              )}
              {v.rueckgaengigVon && (
                <>
                  {" "}
                  <Link href={`/importe/${v.rueckgaengigVon.id}`} className="text-sky-700 underline">
                    {fuelle(tp.machtRueckgaengig, { zeit: zeit.format(v.rueckgaengigVon.erstelltAm) })}
                  </Link>
                </>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">{tp.ziel}</dt>
            <dd>
              {ziel ? (
                <Link href={ziel.href} className="text-sky-700 underline">
                  {ziel.text}
                </Link>
              ) : (
                "–"
              )}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">{tp.stand}</dt>
            <dd>{v.stand ? f.datum(v.stand) : "–"}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-slate-500">{tp.original}</dt>
            <dd>
              {v.dokument ? (
                <a href={`/api/dokumente/${v.dokument.id}`} className="text-sky-700 underline" target="_blank" rel="noreferrer">
                  {v.dokument.dateiname}
                </a>
              ) : (
                <span className="text-slate-500">{tp.ohneOriginal}</span>
              )}
              {v.eingang && (
                <>
                  {" · "}
                  <Link href={`/posteingang/${v.eingang.id}`} className="text-sky-700 underline">
                    {tp.ausPosteingang}
                  </Link>
                </>
              )}
            </dd>
          </div>
        </dl>
      </Karte>

      {plan && (
        <Karte titel={tp.rueckgaengigTitel}>
          {plan.moeglich ? (
            <RueckgaengigFormular
              vorgangId={v.id}
              schritte={plan.schritte.map((s) => ({
                schluessel: s.schluessel,
                art: s.art,
                konflikt: s.konflikt,
                tabelle: tp.tabellen[s.tabelle as keyof typeof tp.tabellen] ?? s.tabelle,
                fundstelle: s.fundstelle,
                felder: s.felder.filter((x) => x.konflikt).map((x) => ({ feld: x.feld, nachImport: zeige(s.tabelle, x.feld, x.nachImport), jetzt: zeige(s.tabelle, x.feld, x.jetzt) })),
              }))}
              texte={{
                hinweis: tp.rueckgaengigHinweis,
                knopf: tp.rueckgaengigKnopf,
                konflikte: tp.konflikte,
                konfliktHinweis: tp.konfliktHinweis,
                zuruecksetzen: tp.entscheidungZuruecksetzen,
                lassen: tp.entscheidungLassen,
                nachImport: tp.nachImport,
                jetzt: tp.jetzt,
                anzahl: tp.rueckgaengigAnzahl,
                arten: tp.schrittArten,
                laeuft: t.allgemein.laden,
              }}
            />
          ) : (
            <p className="text-sm text-slate-600">{tp.rueckgaengigGruende[plan.grund!]}</p>
          )}
        </Karte>
      )}

      <Karte titel={`${tp.aenderungen} (${zeilen.length})`}>
        {zeilen.length === 0 ? (
          <Leer>{tp.keineAenderungen}</Leer>
        ) : (
          <>
            <Tabelle seite={seite}>
              <thead>
                <tr>
                  <th>{tp.nr}</th>
                  <th>{tp.tabelle}</th>
                  <th>{tp.aktion}</th>
                  <th>{tp.feld}</th>
                  <th>{tp.alt}</th>
                  <th>{tp.neu}</th>
                  <th>{tp.fundstelle}</th>
                </tr>
              </thead>
              <tbody>
                {seite.zeilen.map((z, i) => (
                  <tr key={`${z.nr}-${z.feld}-${i}`} className="align-top">
                    <td className="tabular-nums text-slate-500" data-sortwert={String(z.nr).padStart(8, "0")}>
                      {z.nr}
                    </td>
                    <td>{tp.tabellen[z.tabelle as keyof typeof tp.tabellen] ?? z.tabelle}</td>
                    <td>{tp.aktionen[z.aktion]}</td>
                    <td>{z.feld ?? "–"}</td>
                    <td className="max-w-xs break-words text-slate-600">{z.alt}</td>
                    <td className="max-w-xs break-words">{z.neu}</td>
                    <td className="text-slate-600">
                      {z.fundstelle && v.dokument ? (
                        <a href={`/api/dokumente/${v.dokument.id}${/^Seite (\d+)/.test(z.fundstelle) ? `#page=${/^Seite (\d+)/.exec(z.fundstelle)![1]}` : ""}`} className="text-sky-700 underline" target="_blank" rel="noreferrer">
                          {z.fundstelle}
                        </a>
                      ) : (
                        (z.fundstelle ?? "–")
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Tabelle>
            <Seitennavigation seite={seite} pfad={`/importe/${v.id}`} sp={sp} t={t} f={f} />
          </>
        )}
      </Karte>
    </div>
  );
}
