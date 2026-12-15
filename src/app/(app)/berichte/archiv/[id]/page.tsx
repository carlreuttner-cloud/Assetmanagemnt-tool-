import { notFound } from "next/navigation";
import { BerichtAnsicht } from "@/components/bericht-ansicht";
import { Formular } from "@/components/formular";
import { Begriff, Glossar } from "@/components/herleitung";
import { Auswahl, Feld, Karte, KnopfLink, Leer, Marke, Seitenkopf, Tabelle, rechts } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { berichtForm, exportErlaubt, freigabeMoeglich, type BerichtInhalt } from "@/lib/bericht";
import { TEXT_ARTEN, type GeprueftesTextErgebnis } from "@/lib/berichtstext";
import { archivFilter } from "@/lib/daten/quartalsbericht";
import { formatierer } from "@/lib/format";
import { archivFreigeben, archivVerwerfen, textUebernehmen, textVerwerfen, textVorschlagen } from "../aktionen";
import { endfassungHochladen } from "@/app/(app)/analysen/aktionen";
import { AnalyseVorschau } from "@/components/analyse-vorschau";
import { offeneTextpunkte } from "@/lib/analyse/inhalt";
import { ladeMitTexten } from "@/lib/daten/analyse";
import { kiModus } from "@/lib/ki-claude";
import { pruefstellen } from "@/lib/bericht";

/** Vorschau eines archivierten Berichts mit Vier-Augen-Freigabe und Export (erst nach Freigabe). */
export default async function ArchivBerichtSeite({ params, searchParams }: PageProps<"/berichte/archiv/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const kontext = await pruefeZugriff("berichte");
  const sicht = await sichtbarkeit(kontext);
  const t = texte(kontext.mandant.sprache);
  const tw = t.berichtswesen;
  const f = formatierer(kontext.mandant);
  const b = await kontext.db.bericht.findFirst({ where: { id, ...archivFilter(kontext.rolle, sicht.gesellschaftIds) } });
  if (!b) notFound();
  const inhalt = await ladeMitTexten(kontext, b.id, b.inhalt as unknown as BerichtInhalt);
  const schreiben = darf(kontext.rechte, "berichte", "schreiben");
  const analyse = inhalt.version === 2 && !!inhalt.analyse;
  const tv = t.analysen.vorschau;
  const fassungen = analyse ? await kontext.db.berichtsfassung.findMany({ where: { berichtId: b.id }, orderBy: { version: "desc" }, select: { id: true, version: true, dateiname: true, hochgeladenVon: true, hochgeladenAm: true, vergleich: true } }) : [];
  const offen = analyse ? offeneTextpunkte(inhalt) : { fremd: 0, verweise: 0 };
  const zuSehen = analyse ? { luecken: inhalt.luecken.length, pruefstellen: pruefstellen(inhalt).length } : { luecken: 0, pruefstellen: 0 };
  const endfassungLink = fassungen[0] && (exportErlaubt(b.status) || schreiben) ? `/api/berichte/${b.id}/endfassung` : null;
  const freigabe = freigabeMoeglich(b, kontext.benutzer.id);
  const exportiert = exportErlaubt(b.status);
  const tt = t.jahresabschluss.text;
  const vorschlag = b.textVorschlag as unknown as GeprueftesTextErgebnis | null;
  const tgf = t.analysen.gesellschafterbericht.fassungen;
  const gesFassungen = inhalt.gesellschafterFassungen ?? [];
  const fassungLaden = b.status !== "VERWORFEN" && (exportiert || schreiben);
  // Kompaktform mit Herleitungsanhang: zweite Word-Datei
  const herleitungLink = berichtForm(inhalt.analyse) === "KOMPAKT" && inhalt.analyse?.herleitungAnhang ? `/api/berichte/${b.id}/herleitung` : null;
  const textErlaubt = schreiben && b.status === "ENTWURF" && (b.art === "JAHRESABSCHLUSS" || !!inhalt.vorlage);

  return (
    <div className="max-w-6xl space-y-6">
      <Seitenkopf
        titel={`${inhalt.titel}: ${inhalt.umfang}`}
        beschreibung={`${inhalt.untertitel} · ${fuelle(tw.erstelltVon, { name: b.erstelltVonName, datum: f.datumZeit(b.erstelltAm) })}`}
        aktionen={
          exportiert ? (
            <div className="flex gap-2">
              {endfassungLink && <KnopfLink href={endfassungLink} art="primaer">{fuelle(tv.endfassungHerunterladen, { version: fassungen[0].version })}</KnopfLink>}
              <KnopfLink href={`/api/berichte/${b.id}/word`}>{tw.word}</KnopfLink>
              {herleitungLink && <KnopfLink href={herleitungLink}>{t.analysen.kompakt.herleitungDatei}</KnopfLink>}
              <KnopfLink href={`/api/berichte/${b.id}/pdf`}>{tw.pdf}</KnopfLink>
              <KnopfLink href={`/api/berichte/${b.id}/excel`}>{tw.excel}</KnopfLink>
              {inhalt.vorlage && inhalt.vorlage.format !== "PDF" && <KnopfLink href={`/api/berichte/${b.id}/vorlage`}>{fuelle(t.vorlagen.imFormat, { format: inhalt.vorlage.format === "DOCX" ? "Word" : "Excel" })}</KnopfLink>}
              {inhalt.belege && darf(kontext.rechte, "dokumente") && <KnopfLink href={`/api/berichte/${b.id}/zip`}>{fuelle(t.pruefungsunterlagen.zip, {})} ({inhalt.belege.length})</KnopfLink>}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              {schreiben && b.status === "ENTWURF" && (
                <KnopfLink href={`/api/berichte/${b.id}/word`} art="sekundaer">
                  {tw.wordEntwurf}
                </KnopfLink>
              )}
              {schreiben && b.status === "ENTWURF" && herleitungLink && <KnopfLink href={herleitungLink}>{t.analysen.kompakt.herleitungDatei}</KnopfLink>}
              {schreiben && b.status === "ENTWURF" && endfassungLink && <KnopfLink href={endfassungLink}>{fuelle(tv.endfassungHerunterladen, { version: fassungen[0].version })}</KnopfLink>}
              <span className="text-sm text-slate-500" data-export-gesperrt>
                {tw.exportGesperrt}
              </span>
            </div>
          )
        }
      />

      <Karte>
        <div className="flex flex-wrap items-center gap-3" data-status={b.status}>
          <Marke ton={b.status === "FREIGEGEBEN" ? "gut" : b.status === "ENTWURF" ? "warnung" : "neutral"}>{t.quartalsbericht.stati[b.status]}</Marke>
          <span className="text-sm text-slate-600">
            {b.status === "FREIGEGEBEN" && b.freigegebenAm
              ? fuelle(tw.freigegebenVon, { name: b.freigegebenVonName ?? "", datum: f.datumZeit(b.freigegebenAm) })
              : b.status === "VERWORFEN"
                ? fuelle(tw.verworfenHinweis, { grund: b.verworfenGrund ?? "" })
                : tw.entwurfHinweis}
          </span>
          <Begriff k="VierAugen" t={t} />
        </div>
        <p className="mt-2 text-xs text-slate-500">{fuelle(tw.eingefroren, { datum: f.datumZeit(b.erstelltAm) })}</p>
        {inhalt.vorlage && (
          <p className="mt-1 text-xs text-slate-500" data-vorlage>
            {fuelle(t.vorlagen.verwendet, { name: inhalt.vorlage.name, version: inhalt.vorlage.version })} ({inhalt.vorlage.format})
          </p>
        )}
        {schreiben && b.status === "ENTWURF" && (
          <div className="mt-4 flex flex-wrap items-start gap-6">
            {freigabe === "ja" && analyse && (offen.fremd > 0 || offen.verweise > 0) ? (
              <p className="max-w-md text-sm text-red-700" data-freigabe-gesperrt>
                {tv.freigabeGesperrt}
              </p>
            ) : freigabe === "ja" ? (
              <Formular aktion={archivFreigeben.bind(null, b.id)} absenden={tw.freigeben} bestaetigen={tw.freigebenFrage}>
                {analyse && zuSehen.luecken + zuSehen.pruefstellen > 0 && (
                  <label className="flex items-start gap-2 text-sm text-slate-700">
                    <input type="checkbox" name="gesehen" value="ja" required className="mt-1" />
                    {fuelle(tv.gesehen, zuSehen)}
                  </label>
                )}
              </Formular>
            ) : (
              <p className="max-w-md text-sm text-amber-700" data-selbst-freigabe>
                {tw.selbstFreigabe}
              </p>
            )}
            <details>
              <summary className="cursor-pointer text-sm text-red-700">{tw.verwerfen}</summary>
              <Formular aktion={archivVerwerfen.bind(null, b.id)} absenden={tw.verwerfen} art="gefahr" className="mt-2">
                <Feld name="grund" label={tw.verwerfenGrund} pflicht />
              </Formular>
            </details>
          </div>
        )}
      </Karte>

      {textErlaubt && (
        <Karte titel={tt.titel}>
          <div data-ki-text className="space-y-4">
            <p className="text-sm text-slate-600">{tt.hinweis}</p>
            <Formular aktion={textVorschlagen.bind(null, b.id)} absenden={tt.erstellen} laeuftText={tt.laeuft}>
              <Auswahl name="textArt" label={tt.art} wert={vorschlag?.art ?? "LAGEBERICHT"} pflicht optionen={TEXT_ARTEN.map((a) => ({ wert: a, text: tt.arten[a] }))} />
              {inhalt.abschnitte.some((a) => a.id === "text") && <p className="text-xs text-slate-500">{tt.ersetzt}</p>}
            </Formular>
            {vorschlag && (
              <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3" data-text-vorschlag>
                <p className="text-sm font-medium">{fuelle(tt.vorschlag, { art: tt.arten[vorschlag.art], modell: b.textModell ?? "–" })}</p>
                {vorschlag.fremdeZahlen.length > 0 && (
                  <p className="text-sm text-red-700" data-fremde-zahlen>
                    {fuelle(tt.fremdeZahlen, { zahlen: vorschlag.fremdeZahlen.join(", ") })}
                  </p>
                )}
                <Formular aktion={textUebernehmen.bind(null, b.id)} absenden={tt.uebernehmen}>
                  <label className="block text-sm font-medium text-slate-700">
                    {tt.textFeld}
                    <textarea name="text" rows={14} required maxLength={12000} defaultValue={vorschlag.text} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" />
                  </label>
                </Formular>
                <Formular aktion={textVerwerfen.bind(null, b.id)} absenden={tt.verwerfen} art="gefahr" />
              </div>
            )}
          </div>
        </Karte>
      )}

      {analyse && (fassungen.length > 0 || (schreiben && b.status === "ENTWURF")) && (
        <Karte titel={tv.endfassung}>
          <div className="space-y-3" data-endfassung>
            <p className="text-sm text-slate-600">{tv.endfassungHinweis}</p>
            {schreiben && b.status === "ENTWURF" && (
              <Formular aktion={endfassungHochladen.bind(null, b.id)} absenden={tv.endfassungHochladen} zuruecksetzen>
                <label className="block text-sm font-medium text-slate-700">
                  {tv.endfassungDatei}
                  <input type="file" name="datei" required accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="mt-1 block text-sm" />
                </label>
              </Formular>
            )}
            {fassungen.length > 0 && (
              <ul className="space-y-2 text-sm">
                {fassungen.map((x) => {
                  const v = x.vergleich as { fremd?: string[]; fehlend?: string[] };
                  return (
                    <li key={x.id} data-fassung={x.version}>
                      <span className="font-medium">{fuelle(tv.endfassungVersion, { version: x.version, datei: x.dateiname, datum: f.datumZeit(x.hochgeladenAm), name: x.hochgeladenVon })}</span>
                      {(v.fremd ?? []).length > 0 && <p className="text-amber-800">{fuelle(tv.endfassungFremd, { zahlen: v.fremd!.join(", ") })}</p>}
                      {(v.fehlend ?? []).length > 0 && <p className="text-amber-800">{fuelle(tv.endfassungFehlend, { werte: v.fehlend!.join(", ") })}</p>}
                      {!(v.fremd ?? []).length && !(v.fehlend ?? []).length && <p className="text-emerald-700">{tv.endfassungGleich}</p>}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Karte>
      )}

      {analyse && inhalt.analyse?.art === "GESELLSCHAFTERBERICHT" && (
        <Karte titel={tgf.titel}>
          <div className="space-y-3" data-gesellschafter-fassungen>
            <p className="text-sm text-slate-600">{tgf.beschreibung}</p>
            {gesFassungen.length === 0 ? (
              <Leer>{tgf.leer}</Leer>
            ) : (
              <>
                {fassungLaden && (
                  <KnopfLink href={`/api/berichte/${b.id}/gesellschafter/alle`} art="sekundaer">
                    {tgf.alle} ({gesFassungen.length})
                  </KnopfLink>
                )}
                <Tabelle>
                  <thead>
                    <tr>
                      <th>{t.analysen.jahresbericht.spalten.gesellschafter}</th>
                      <th>{t.analysen.jahresbericht.spalten.gesellschaft}</th>
                      <th>{tgf.spaltePortal}</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {gesFassungen.map((x) => (
                      <tr key={x.id} data-fassung-gesellschafter={x.id}>
                        <td>{x.name}</td>
                        <td>{x.gesellschaft}</td>
                        <td>{x.mitgliedschaftId ? <Marke ton="gut">{tgf.portal}</Marke> : <span className="text-slate-500">{tgf.keinPortal}</span>}</td>
                        <td className={rechts}>
                          {fassungLaden ? (
                            <a href={`/api/berichte/${b.id}/gesellschafter/${x.id}`} className="text-teal-700 hover:underline">
                              {exportiert ? tgf.word : tgf.wordEntwurf}
                            </a>
                          ) : (
                            "–"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Tabelle>
              </>
            )}
          </div>
        </Karte>
      )}

      {analyse ? (
        <AnalyseVorschau
          id={b.id}
          inhalt={inhalt}
          bearbeiten={schreiben && b.status === "ENTWURF"}
          kiModus={kiModus()}
          auto={sp.texte === "neu"}
          seiten={berichtForm(inhalt.analyse) === "KOMPAKT" && b.status !== "VERWORFEN" && (schreiben || exportErlaubt(b.status)) ? `/api/berichte/${b.id}/seiten` : null}
          t={t}
          f={f}
        />
      ) : (
        <BerichtAnsicht inhalt={inhalt} t={t} f={f} mitPruefstellen={b.status === "ENTWURF"} />
      )}

      <Glossar begriffe={["VierAugen", "JNKM", "LTV", "DSCR", "ICR", "DebtYield", "Headroom", "Restschuld", "Kapitaldienst", "Covenant", "EBITDA", "EBIT", "EBT", "Eigenkapitalquote", "EBITDAMarge", "Zinsdeckung", "Nettoverschuldung"]} t={t} />
    </div>
  );
}
