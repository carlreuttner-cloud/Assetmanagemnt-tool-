import type { Metadata } from "next";
import { Formular } from "@/components/formular";
import { fuelle, texte } from "@/i18n";
import { isoDatum } from "@/lib/datum";
import { besuchProtokollieren, findeRaum } from "@/lib/daten/transaktionsraum";
import { formatierer } from "@/lib/format";
import { leseFundstellen } from "@/lib/transaktionsraum";
import { frageStellen } from "./aktionen";

// Der Schlüssel steht im Pfad: nicht indexieren und nicht als Referrer weitergeben.
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * Öffentliche Seite des Transaktionsdatenraums: nur freigegebene Dokumente und freigegebene Antworten,
 * keine anderen Daten der App. Zugang allein über den persönlichen Schlüssel.
 */
export default async function TransaktionsraumExtern({ params }: PageProps<"/transaktion/[schluessel]">) {
  const { schluessel } = await params;
  const raum = await findeRaum(schluessel);
  const t = texte(raum?.mandant.sprache);
  const tt = t.transaktionen;
  const te = tt.extern;

  if (!raum || raum.status !== "aktiv") {
    return (
      <main className="flex min-h-screen items-start justify-center px-4 py-12">
        <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
          <h1 className="text-xl font-semibold">{te.seitentitel}</h1>
          <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900" data-link-ungueltig>
            {te.ungueltig}
          </p>
        </div>
      </main>
    );
  }

  const f = formatierer(raum.mandant);
  const [dokumente, fragen] = await Promise.all([
    raum.db.transaktionsraumDokument.findMany({
      where: { raumId: raum.id },
      orderBy: { dokument: { titel: "asc" } },
      select: { dokument: { select: { id: true, titel: true, kategorie: true, jahr: true, dokumentDatum: true } } },
    }),
    raum.db.transaktionsfrage.findMany({ where: { raumId: raum.id }, orderBy: { gestelltAm: "desc" }, select: { id: true, frage: true, gestelltVon: true, gestelltAm: true, status: true, antwort: true, fundstellen: true } }),
  ]);
  await besuchProtokollieren(raum, tt.gegenparteiWer);
  const freigegeben = new Set(dokumente.map((d) => d.dokument.id));
  const pfad = (id: string) => `/api/transaktion/${schluessel}/${id}`;

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-10">
      <header>
        <h1 className="text-2xl font-semibold">{fuelle(te.fuer, { name: raum.name })}</h1>
        <p className="mt-1 text-sm text-slate-600">{fuelle(te.von, { mandant: raum.mandant.name, gegenpartei: raum.gegenpartei })}</p>
        <p className="mt-1 text-xs text-slate-500">{fuelle(te.gueltigBis, { datum: f.datum(isoDatum(raum.gueltigBis)) })}</p>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 text-lg font-semibold">{te.dokumente}</h2>
        {dokumente.length === 0 ? (
          <p className="text-sm text-slate-500">{te.keineDokumente}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {dokumente.map(({ dokument: d }) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2" data-dokument={d.titel}>
                <div>
                  <div className="text-sm font-medium">{d.titel}</div>
                  <div className="text-xs text-slate-500">{[d.kategorie, d.dokumentDatum ? f.datum(isoDatum(d.dokumentDatum)) : d.jahr].filter(Boolean).join(" · ")}</div>
                </div>
                <a href={pfad(d.id)} target="_blank" rel="noreferrer" className="text-sm font-medium text-teal-700 hover:underline">
                  {te.oeffnen}
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="mb-1 text-lg font-semibold">{te.fragen}</h2>
        <p className="mb-4 text-xs text-slate-500">{fuelle(te.fragenHinweis, { mandant: raum.mandant.name })}</p>
        {fragen.length === 0 ? (
          <p className="text-sm text-slate-500">{te.keineFragen}</p>
        ) : (
          <div className="space-y-3">
            {fragen.map((q) => (
              <div key={q.id} className="rounded-lg border border-slate-200 p-3" data-frage={q.status}>
                <p className="text-sm font-medium whitespace-pre-line">{q.frage}</p>
                <p className="text-xs text-slate-500">{fuelle(tt.gestellt, { name: q.gestelltVon, datum: f.datum(isoDatum(q.gestelltAm)) })}</p>
                {q.status === "BEANTWORTET" || q.status === "ABGELEHNT" ? (
                  <div className="mt-2 rounded-md bg-slate-50 p-3">
                    {q.status === "ABGELEHNT" && <p className="mb-1 text-xs font-medium text-slate-500">{te.nichtBeantwortet}</p>}
                    <p className="text-sm whitespace-pre-line">{q.antwort}</p>
                    <ul className="mt-2 space-y-1 text-xs text-slate-600">
                      {leseFundstellen(q.fundstellen)
                        .filter((x) => freigegeben.has(x.dokumentId))
                        .map((x, i) => (
                          <li key={i}>
                            <a href={`${pfad(x.dokumentId)}#page=${x.seite}`} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                              {fuelle(te.fundstelle, { titel: x.titel, seite: x.seite })}
                            </a>
                            : „{x.zitat}“
                          </li>
                        ))}
                    </ul>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">{te.offen}</p>
                )}
              </div>
            ))}
          </div>
        )}
        {raum.fragenErlaubt && (
          <div className="mt-6 border-t border-slate-100 pt-4">
            <Formular aktion={frageStellen.bind(null, schluessel)} absenden={te.absenden} zuruecksetzen>
              <label className="block text-sm">
                <span className="font-medium text-slate-700">{te.name}</span>
                <input name="name" required maxLength={120} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="block text-sm">
                <span className="font-medium text-slate-700">{te.frage}</span>
                <textarea name="frage" required rows={3} maxLength={2000} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              </label>
            </Formular>
          </div>
        )}
      </section>
    </main>
  );
}
