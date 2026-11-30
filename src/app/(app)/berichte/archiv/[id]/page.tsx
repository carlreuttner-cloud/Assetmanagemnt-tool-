import { notFound } from "next/navigation";
import { BerichtAnsicht } from "@/components/bericht-ansicht";
import { Formular } from "@/components/formular";
import { Begriff, Glossar } from "@/components/herleitung";
import { Feld, Karte, KnopfLink, Marke, Seitenkopf } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { exportErlaubt, freigabeMoeglich, type BerichtInhalt } from "@/lib/bericht";
import { berichtFilter } from "@/lib/daten/quartalsbericht";
import { formatierer } from "@/lib/format";
import { archivFreigeben, archivVerwerfen } from "../aktionen";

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

  return (
    <div className="max-w-6xl space-y-6">
      <Seitenkopf
        titel={`${inhalt.titel}: ${inhalt.umfang}`}
        beschreibung={`${inhalt.untertitel} · ${fuelle(tw.erstelltVon, { name: b.erstelltVonName, datum: f.datumZeit(b.erstelltAm) })}`}
        aktionen={
          exportiert ? (
            <div className="flex gap-2">
              <KnopfLink href={`/api/berichte/${b.id}/pdf`}>{tw.pdf}</KnopfLink>
              <KnopfLink href={`/api/berichte/${b.id}/excel`}>{tw.excel}</KnopfLink>
              {inhalt.belege && darf(kontext.rechte, "dokumente") && <KnopfLink href={`/api/berichte/${b.id}/zip`}>{fuelle(t.pruefungsunterlagen.zip, {})} ({inhalt.belege.length})</KnopfLink>}
            </div>
          ) : (
            <span className="text-sm text-slate-500" data-export-gesperrt>
              {tw.exportGesperrt}
            </span>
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

      <BerichtAnsicht inhalt={inhalt} t={t} f={f} mitPruefstellen={b.status === "ENTWURF"} />

      <Glossar begriffe={["VierAugen", "JNKM", "LTV", "DSCR", "ICR", "DebtYield", "Headroom", "Restschuld", "Kapitaldienst", "Covenant"]} t={t} />
    </div>
  );
}
