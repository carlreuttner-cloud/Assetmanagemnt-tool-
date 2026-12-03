import Link from "next/link";
import { notFound } from "next/navigation";
import { Formular } from "@/components/formular";
import { Feld, Karte, KnopfLink, Marke, Seitenkopf, Tabelle, type Ton } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { katalogBericht, vorlagenFilter } from "@/lib/daten/vorlagen";
import { formatierer } from "@/lib/format";
import { MAX_VORLAGE_MB, datenkatalog, type VorlagenStruktur, type Zuordnung } from "@/lib/vorlagen";
import { vorlageAnalysieren, vorlageArchivieren, vorlageHochladen, zuordnungBestaetigen } from "../aktionen";

const STATUS_TON: Record<"NEU" | "ZUORDNUNG_OFFEN" | "AKTIV" | "ARCHIVIERT", Ton> = { NEU: "neutral", ZUORDNUNG_OFFEN: "warnung", AKTIV: "gut", ARCHIVIERT: "neutral" };

/** Eine Vorlage: Analyse, Zuordnung der Positionen (Vorschlag → Bestätigung), Textbausteine, Versionen. */
export default async function VorlageSeite({ params }: PageProps<"/berichte/vorlagen/[id]">) {
  const { id } = await params;
  const kontext = await pruefeZugriff("berichte", "schreiben");
  const sicht = await sichtbarkeit(kontext);
  const t = texte(kontext.mandant.sprache);
  const tv = t.vorlagen;
  const f = formatierer(kontext.mandant);
  const v = await kontext.db.berichtsvorlage.findFirst({ where: { id, ...vorlagenFilter(sicht) }, include: { gesellschaft: { select: { name: true } } } });
  if (!v) notFound();
  const struktur = v.struktur as unknown as VorlagenStruktur | null;
  const zuordnungen = (v.zuordnungen as unknown as Zuordnung[] | null) ?? [];
  const [versionen, bericht] = await Promise.all([
    kontext.db.berichtsvorlage.findMany({
      where: { name: v.name, berichtArt: v.berichtArt, gesellschaftId: v.gesellschaftId, ...vorlagenFilter(sicht) },
      orderBy: { version: "desc" },
      select: { id: true, version: true, status: true, format: true, dateiname: true, erstelltVonName: true, erstelltAm: true },
    }),
    struktur ? katalogBericht(kontext, sicht, v.berichtArt, v.gesellschaftId) : null,
  ]);
  const katalog = bericht ? datenkatalog(bericht.inhalt) : [];
  const aktuell = versionen[0]?.id === v.id;
  const offen = v.status !== "ARCHIVIERT";

  const zuordnungsTabelle = struktur && (
            <Tabelle>
              <thead>
                <tr>
                  <th>{tv.spalten.abschnitt}</th>
                  <th>{tv.spalten.position}</th>
                  <th>{tv.spalten.laut}</th>
                  {v.format === "XLSX" && <th>{tv.spalten.zelle}</th>}
                  <th>{tv.spalten.zuordnung}</th>
                </tr>
              </thead>
              <tbody>
                {struktur.positionen.map((p) => {
                  const z = zuordnungen.find((x) => x.nr === p.nr);
                  const bestaetigt = v.status === "AKTIV" || v.status === "ARCHIVIERT";
                  const wahl = bestaetigt ? z?.datenpunkt : z?.vorschlag;
                  return (
                    <tr key={p.nr} data-position={p.nr}>
                      <td>{p.abschnitt}</td>
                      <td className="font-medium">{p.bezeichnung}</td>
                      <td>{p.wertLautVorlage ?? "–"}</td>
                      {v.format === "XLSX" && <td>{p.fundstelle ?? "–"}</td>}
                      <td data-sortwert={wahl ?? ""}>
                        <div className="flex items-center gap-2">
                          <select name={`z-${p.nr}`} defaultValue={wahl ?? ""} disabled={!offen} className="w-full max-w-md rounded-md border border-slate-300 px-2 py-1 text-sm">
                            <option value="">{tv.keineDaten}</option>
                            {wahl && !katalog.some((k) => k.schluessel === wahl) && <option value={wahl}>{wahl}</option>}
                            {katalog.map((k) => (
                              <option key={k.schluessel} value={k.schluessel}>
                                {k.label}
                              </option>
                            ))}
                          </select>
                          {bestaetigt ? <Marke ton="gut">{tv.bestaetigtMarke}</Marke> : z?.vorschlag ? <Marke ton="warnung">{tv.vorschlagMarke}</Marke> : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Tabelle>
  );

  return (
    <div className="max-w-6xl space-y-6">
      <Seitenkopf
        titel={`${v.name} · ${fuelle(tv.versionText, { version: v.version })}`}
        beschreibung={`${t.berichtswesen.arten[v.berichtArt]} · ${v.gesellschaft?.name ?? tv.alleGesellschaften} · ${v.format} · ${v.dateiname}`}
        aktionen={
          <div className="flex items-center gap-3">
            <Link href="/berichte/vorlagen" className="text-sm text-teal-700 hover:underline">
              {tv.titel}
            </Link>
            <KnopfLink href={`/api/berichtsvorlagen/${v.id}`}>{tv.herunterladen}</KnopfLink>
          </div>
        }
      />

      <Karte>
        <div className="flex flex-wrap items-center gap-3" data-vorlage-status={v.status}>
          <Marke ton={STATUS_TON[v.status]}>{tv.stati[v.status]}</Marke>
          <span className="text-sm text-slate-600">
            {v.analysiertAm && struktur
              ? fuelle(tv.analysiert, { datum: f.datumZeit(v.analysiertAm), modell: v.analyseModell ?? "–", positionen: struktur.positionen.length, abschnitte: struktur.abschnitte.length, bausteine: struktur.textbausteine.length })
              : fuelle(tv.analyseHinweis, { gesellschaft: v.gesellschaft?.name ?? tv.alleGesellschaften })}
          </span>
        </div>
        {v.bestaetigtAm && <p className="mt-2 text-sm text-emerald-700">{fuelle(tv.bestaetigtVon, { name: v.bestaetigtVonName ?? "", datum: f.datumZeit(v.bestaetigtAm) })}</p>}
        {offen && (
          <div className="mt-4 flex flex-wrap items-start gap-6">
            <Formular aktion={vorlageAnalysieren.bind(null, v.id)} absenden={struktur ? tv.erneutAnalysieren : tv.analysieren} laeuftText={tv.analyseLaeuft} art={struktur ? "sekundaer" : "primaer"} />
            <Formular aktion={vorlageArchivieren.bind(null, v.id)} absenden={tv.archivieren} bestaetigen={tv.archivierenFrage} art="gefahr" />
          </div>
        )}
      </Karte>

      {struktur && (
        <Karte titel={tv.zuordnung}>
          <p className="mb-3 text-sm text-slate-600">{tv.zuordnungHinweis}</p>
          {offen ? <Formular aktion={zuordnungBestaetigen.bind(null, v.id)} absenden={tv.bestaetigen}>{zuordnungsTabelle}</Formular> : zuordnungsTabelle}
        </Karte>
      )}

      {struktur && (
        <Karte titel={tv.textbausteine}>
          <p className="mb-3 text-sm text-slate-600">{tv.textbausteineHinweis}</p>
          {struktur.textbausteine.length === 0 ? (
            <p className="text-sm text-slate-500">{tv.keineTextbausteine}</p>
          ) : (
            <ul className="space-y-2 text-sm text-slate-700">
              {struktur.textbausteine.map((b, i) => (
                <li key={i} className="rounded-md bg-slate-50 p-2">
                  {b}
                </li>
              ))}
            </ul>
          )}
        </Karte>
      )}

      <Karte titel={tv.versionen}>
        <Tabelle>
          <thead>
            <tr>
              <th>{tv.listSpalten.version}</th>
              <th>{tv.listSpalten.status}</th>
              <th>{tv.listSpalten.format}</th>
              <th>{tv.listSpalten.erstellt}</th>
            </tr>
          </thead>
          <tbody>
            {versionen.map((x) => (
              <tr key={x.id}>
                <td data-sortwert={x.version}>
                  <Link href={`/berichte/vorlagen/${x.id}`} className={x.id === v.id ? "font-semibold" : "hover:underline"}>
                    {fuelle(tv.versionText, { version: x.version })}
                  </Link>
                </td>
                <td>
                  <Marke ton={STATUS_TON[x.status]}>{tv.stati[x.status]}</Marke>
                </td>
                <td>
                  {x.format} · {x.dateiname}
                </td>
                <td className="text-sm" data-sortwert={x.erstelltAm.toISOString()}>
                  {fuelle(t.berichtswesen.erstelltVon, { name: x.erstelltVonName, datum: f.datumZeit(x.erstelltAm) })}
                </td>
              </tr>
            ))}
          </tbody>
        </Tabelle>
        {aktuell && (
          <details className="mt-4">
            <summary className="cursor-pointer text-sm text-sky-700">{tv.neueVersion}</summary>
            <p className="my-2 text-sm text-slate-600">{tv.neueVersionHinweis}</p>
            <Formular aktion={vorlageHochladen} absenden={tv.absenden} laeuftText={tv.laeuft}>
              <input type="hidden" name="vorgaengerId" value={v.id} />
              <Feld name="datei" label={tv.datei} typ="file" accept=".pdf,.docx,.xlsx" hinweis={fuelle(tv.dateiHinweis, { mb: MAX_VORLAGE_MB })} pflicht />
            </Formular>
          </details>
        )}
      </Karte>
    </div>
  );
}
