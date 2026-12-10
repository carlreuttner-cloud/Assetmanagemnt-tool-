import { notFound } from "next/navigation";
import { BerichtAnsicht } from "@/components/bericht-ansicht";
import { Formular } from "@/components/formular";
import { Begriff, Glossar } from "@/components/herleitung";
import { Auswahl, Feld, Karte, KnopfLink, Marke, Seitenkopf } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { exportErlaubt, freigabeMoeglich, type BerichtInhalt } from "@/lib/bericht";
import { TEXT_ARTEN, type GeprueftesTextErgebnis } from "@/lib/berichtstext";
import { berichtFilter } from "@/lib/daten/quartalsbericht";
import { formatierer } from "@/lib/format";
import { archivFreigeben, archivVerwerfen, textUebernehmen, textVerwerfen, textVorschlagen } from "../aktionen";

/** Vorschau eines archivierten Berichts mit Vier-Augen-Freigabe und Export (erst nach Freigabe). */
export default async function ArchivBerichtSeite({ params }: PageProps<"/berichte/archiv/[id]">) {
  const { id } = await params;
  const kontext = await pruefeZugriff("berichte");
  const sicht = await sichtbarkeit(kontext);
  const t = texte(kontext.mandant.sprache);
  const tw = t.berichtswesen;
  const f = formatierer(kontext.mandant);
  const b = await kontext.db.bericht.findFirst({ where: { id, ...berichtFilter(kontext.rolle, sicht.gesellschaftIds) } });
  if (!b) notFound();
  const inhalt = b.inhalt as unknown as BerichtInhalt;
  const schreiben = darf(kontext.rechte, "berichte", "schreiben");
  const freigabe = freigabeMoeglich(b, kontext.benutzer.id);
  const exportiert = exportErlaubt(b.status);
  const tt = t.jahresabschluss.text;
  const vorschlag = b.textVorschlag as unknown as GeprueftesTextErgebnis | null;
  const textErlaubt = schreiben && b.status === "ENTWURF" && (b.art === "JAHRESABSCHLUSS" || !!inhalt.vorlage);

  return (
    <div className="max-w-6xl space-y-6">
      <Seitenkopf
        titel={`${inhalt.titel}: ${inhalt.umfang}`}
        beschreibung={`${inhalt.untertitel} · ${fuelle(tw.erstelltVon, { name: b.erstelltVonName, datum: f.datumZeit(b.erstelltAm) })}`}
        aktionen={
          exportiert ? (
            <div className="flex gap-2">
              <KnopfLink href={`/api/berichte/${b.id}/word`}>{tw.word}</KnopfLink>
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
            {freigabe === "ja" ? (
              <Formular aktion={archivFreigeben.bind(null, b.id)} absenden={tw.freigeben} bestaetigen={tw.freigebenFrage} />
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

      <BerichtAnsicht inhalt={inhalt} t={t} f={f} mitPruefstellen={b.status === "ENTWURF"} />

      <Glossar begriffe={["VierAugen", "JNKM", "LTV", "DSCR", "ICR", "DebtYield", "Headroom", "Restschuld", "Kapitaldienst", "Covenant", "EBITDA", "EBIT", "EBT", "Eigenkapitalquote", "EBITDAMarge", "Zinsdeckung", "Nettoverschuldung"]} t={t} />
    </div>
  );
}
