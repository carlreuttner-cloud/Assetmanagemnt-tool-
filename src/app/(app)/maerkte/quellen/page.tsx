import Link from "next/link";
import { Formular } from "@/components/formular";
import { Auswahl, Feld, Felder, Karte, Marke, Seitenkopf, Tabelle } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { isoDatum } from "@/lib/datum";
import { formatierer } from "@/lib/format";
import { BEZAHLTE_QUELLEN } from "@/lib/marktquellen";
import { angebotEintragen } from "../aktionen";

/** Entscheidungsvorlage: bezahlte bzw. lizenzierte Marktdatenquellen mit Preismodell und eigenen Angeboten. */
export default async function MarktquellenSeite() {
  const kontext = await pruefeZugriff("haeuser");
  const t = texte(kontext.mandant.sprache);
  const tq = t.marktquellen;
  const f = formatierer(kontext.mandant);
  const angebote = await kontext.db.marktquelleAngebot.findMany({ orderBy: [{ stand: "desc" }, { erstelltAm: "desc" }] });
  const schreiben = darf(kontext.rechte, "haeuser", "schreiben");

  return (
    <div className="max-w-6xl space-y-6">
      <Link href="/maerkte" className="text-sm text-slate-600 hover:underline">
        ← {tq.zurueck}
      </Link>
      <Seitenkopf titel={tq.titel} beschreibung={tq.beschreibung} />
      <Karte>
        <Tabelle>
          <thead>
            <tr>
              <th>{tq.spalten.quelle}</th>
              <th>{tq.spalten.inhalt}</th>
              <th>{tq.spalten.preismodell}</th>
              <th>{tq.spalten.kosten}</th>
              <th>{tq.spalten.stand}</th>
              <th>{tq.spalten.link}</th>
            </tr>
          </thead>
          <tbody>
            {BEZAHLTE_QUELLEN.map((q) => {
              const text = tq.quellen[q.schluessel];
              const a = angebote.find((x) => x.quelle === q.schluessel);
              return (
                <tr key={q.schluessel} data-quelle={q.schluessel} className="align-top">
                  <td className="font-medium">{text.name}</td>
                  <td className="max-w-xs text-xs">{text.inhalt}</td>
                  <td className="max-w-xs text-xs">
                    <Marke ton={q.preisOeffentlich ? "gut" : "neutral"}>{q.preisOeffentlich ? tq.oeffentlich : tq.aufAnfrage}</Marke>
                    <div className="mt-1">{text.preis}</div>
                  </td>
                  <td className="max-w-xs text-xs" data-sortwert={a ? a.kosten : ""}>
                    {a ? (
                      <>
                        <div className="font-medium">{a.kosten}</div>
                        {a.notiz && <div>{a.notiz}</div>}
                        <div className="text-slate-500">{fuelle(tq.eingetragen, { name: a.eingetragenVon })}</div>
                      </>
                    ) : (
                      <span className="text-slate-500">{tq.kostenUnbekannt}</span>
                    )}
                  </td>
                  <td className="text-xs" data-sortwert={a ? isoDatum(a.stand) : ""}>{a ? f.datum(isoDatum(a.stand)) : "–"}</td>
                  <td className="text-xs">
                    {q.link ? (
                      <a href={q.link} target="_blank" rel="noopener noreferrer" className="text-sky-700 underline">
                        {tq.oeffnen}
                      </a>
                    ) : (
                      "–"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Tabelle>
        <p className="mt-3 text-xs text-slate-500">
          {tq.hinweisPreise} {tq.verlaufHinweis}
        </p>
        {schreiben && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            <h3 className="mb-2 text-sm font-semibold">{tq.neu}</h3>
            <Formular aktion={angebotEintragen} absenden={tq.eintragen} zuruecksetzen>
              <Felder>
                <Auswahl name="quelle" label={tq.quelle} pflicht optionen={BEZAHLTE_QUELLEN.map((q) => ({ wert: q.schluessel, text: tq.quellen[q.schluessel].name }))} />
                <Feld name="kosten" label={tq.kosten} pflicht />
                <Feld name="stand" label={tq.stand} typ="date" pflicht />
                <Feld name="notiz" label={tq.notiz} />
              </Felder>
            </Formular>
          </div>
        )}
      </Karte>
    </div>
  );
}
