import Link from "next/link";
import { notFound } from "next/navigation";
import { Formular } from "@/components/formular";
import { Karte, Leer, Marke, Seitenkopf, Tabelle, rechts } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { isoDatum } from "@/lib/datum";
import { gleicherOrt, sichtbareOrte } from "@/lib/daten/maerkte";
import { formatierer } from "@/lib/format";
import { dezimal, type Decimal } from "@/lib/geld";
import { passenderMarktwert, type Marktdatum } from "@/lib/marktvergleich";
import { schonGespeichert, type RechercheArt, type Verworfen, type Vorschlag } from "@/lib/marktrecherche";
import { rechercheAbschliessen, vorschlagEntscheiden } from "../../aktionen";

/** Vorschläge einer KI-Marktrecherche prüfen: je Wert übernehmen oder verwerfen. Gespeichert wird nur Bestätigtes. */
export default async function MarktrechercheSeite({ params }: PageProps<"/maerkte/recherche/[id]">) {
  const { id } = await params;
  const kontext = await pruefeZugriff("haeuser");
  const t = texte(kontext.mandant.sprache);
  const tr = t.marktrecherche;
  const tv = t.marktvergleich;
  const f = formatierer(kontext.mandant);
  const r = await kontext.db.marktrecherche.findFirst({ where: { id } });
  // Recherchen zu Städten ohne sichtbares Haus bleiben verborgen (Hausverwaltung, Investoren).
  if (!r || !(await sichtbareOrte(kontext)).some((o) => gleicherOrt(o.ort, r.ort))) notFound();
  const [roh, weitere] = await Promise.all([
    kontext.db.marktdatum.findMany({ where: { hausId: null, ort: { equals: r.ort, mode: "insensitive" } } }),
    kontext.db.marktrecherche.findMany({ where: { ort: { equals: r.ort, mode: "insensitive" } }, orderBy: { erstelltAm: "desc" }, select: { id: true, erstelltAm: true, gestartetVon: true, vorschlaege: true } }),
  ]);
  const daten: Marktdatum[] = roh.map((d) => ({ id: d.id, art: d.art, hausId: null, ort: d.ort, stadtteil: d.stadtteil, wert: dezimal(d.wert), stichtag: isoDatum(d.stichtag), quelle: d.quelle, zinsbindungJahre: null }));
  const vorschlaege = r.vorschlaege as unknown as Vorschlag[];
  const verworfen = (r.verworfen as unknown as Verworfen[] | null) ?? [];
  const hinweise = (r.hinweise as unknown as string[] | null) ?? [];
  const schreiben = darf(kontext.rechte, "haeuser", "schreiben") && r.status === "OFFEN";
  const fmt = (art: RechercheArt, w: Decimal) => (art === "MIETE_WOHNEN" || art === "MIETE_GEWERBE" ? `${f.betrag(w)}/m²` : art === "KAUFPREISFAKTOR" ? f.faktor(w, 1) : f.prozent(w, 2));
  const stichtag = ansichtStichtag(kontext);

  return (
    <div className="max-w-6xl space-y-6">
      <Link href="/maerkte" className="text-sm text-slate-600 hover:underline">
        ← {tr.zurueck}
      </Link>
      <Seitenkopf titel={fuelle(tr.detailTitel, { ort: r.ort })} beschreibung={fuelle(tr.detailBeschreibung, { datum: f.datum(isoDatum(r.erstelltAm)) })} />
      <p className="text-xs text-slate-500" data-recherche-status={r.status}>
        <Marke ton={r.status === "OFFEN" ? "warnung" : "neutral"}>{tr.status[r.status]}</Marke> {fuelle(tr.meta, { name: r.gestartetVon, datum: f.datumZeit(r.erstelltAm), modell: r.modell })}
      </p>

      <Karte titel={tr.vorschlaege}>
        {vorschlaege.length === 0 ? (
          <Leer>{tr.keineVorschlaege}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tr.spalten.art}</th>
                <th className={rechts}>{tr.spalten.wert}</th>
                <th>{tr.spalten.stichtag}</th>
                <th>{tr.spalten.quelle}</th>
                <th className={rechts}>{tr.spalten.bisher}</th>
                <th>{tr.spalten.entscheidung}</th>
              </tr>
            </thead>
            <tbody>
              {vorschlaege.map((v) => {
                const wert = dezimal(v.wert);
                const bisher = passenderMarktwert(daten, v.art, { ort: r.ort, stadtteil: v.stadtteil }, stichtag);
                const gleich = schonGespeichert(v, daten);
                return (
                  <tr key={v.nr} data-vorschlag={v.nr} data-entscheidung={v.entscheidung ?? ""} className="align-top">
                    <td>
                      {tv.artenKurz[v.art]}
                      {v.stadtteil && <div className="text-xs text-slate-500">{v.stadtteil}</div>}
                    </td>
                    <td className={rechts} data-sortwert={wert.toFixed(4)}>
                      <span className="font-medium">{fmt(v.art, wert)}</span>
                      {v.wertVon && v.wertBis && <div className="text-xs text-slate-500">{`${fmt(v.art, dezimal(v.wertVon))} – ${fmt(v.art, dezimal(v.wertBis))}`}</div>}
                    </td>
                    <td data-sortwert={v.stichtag}>{f.datum(v.stichtag)}</td>
                    <td className="max-w-md text-xs">
                      <div className="font-medium">{v.quelle}</div>
                      <div className="text-slate-500">
                        {tr.quellenArt[v.quellenArt]} ·{" "}
                        {v.link ? (
                          <a href={v.link} target="_blank" rel="noopener noreferrer" className="text-sky-700 underline">
                            {tr.quelleOeffnen}
                          </a>
                        ) : (
                          tr.ohneLink
                        )}
                      </div>
                      {v.wertAusSpanne && <div className="text-amber-700">{tr.ausSpanne}</div>}
                      <blockquote className="mt-1 border-l-2 border-slate-200 pl-2 text-slate-600">„{v.zitat}“</blockquote>
                    </td>
                    <td className={`${rechts} text-xs`}>
                      {bisher ? fuelle(tr.bisherText, { wert: fmt(v.art, bisher.datum.wert), datum: f.datum(bisher.datum.stichtag) }) : <span className="text-slate-500">{tr.bisherKein}</span>}
                      {gleich && !v.entscheidung && <div className="text-amber-700">{tr.schonGespeichert}</div>}
                    </td>
                    <td className="text-xs">
                      {v.entscheidung ? (
                        <>
                          <Marke ton={v.entscheidung === "uebernommen" ? "gut" : "neutral"}>{tr[v.entscheidung]}</Marke>
                          <div className="mt-1 text-slate-500">{fuelle(tr.entschieden, { entscheidung: tr[v.entscheidung], name: v.entschiedenVon ?? "–", datum: v.entschiedenAm ? f.datum(isoDatum(new Date(v.entschiedenAm))) : "–" })}</div>
                        </>
                      ) : schreiben ? (
                        <div className="flex flex-col gap-2">
                          <Formular aktion={vorschlagEntscheiden.bind(null, r.id, v.nr, "uebernommen")} absenden={tr.uebernehmen} className="" />
                          <Formular aktion={vorschlagEntscheiden.bind(null, r.id, v.nr, "verworfen")} absenden={tr.verwerfen} art="sekundaer" className="" />
                        </div>
                      ) : (
                        tr.status.OFFEN
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabelle>
        )}
        {schreiben && vorschlaege.some((v) => !v.entscheidung) && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            <Formular aktion={rechercheAbschliessen.bind(null, r.id)} absenden={tr.abschliessen} art="sekundaer" bestaetigen={tr.abschliessenFrage} />
          </div>
        )}
      </Karte>

      {hinweise.length > 0 && (
        <Karte titel={tr.hinweiseTitel}>
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
            {hinweise.map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ul>
        </Karte>
      )}

      {verworfen.length > 0 && (
        <Karte titel={tr.verworfenTitel}>
          <p className="mb-3 text-xs text-slate-500">{tr.verworfenHinweis}</p>
          <Tabelle>
            <thead>
              <tr>
                <th>{tr.spalten.angabe}</th>
                <th>{tr.spalten.grund}</th>
              </tr>
            </thead>
            <tbody>
              {verworfen.map((x, i) => (
                <tr key={i} data-verworfen={x.grund}>
                  <td className="text-xs">{x.text}</td>
                  <td className="text-xs">{tr.gruende[x.grund]}</td>
                </tr>
              ))}
            </tbody>
          </Tabelle>
        </Karte>
      )}

      <Karte titel={tr.verlauf}>
        <ul className="space-y-1 text-sm">
          {weitere.map((w) => {
            const vs = w.vorschlaege as unknown as Vorschlag[];
            const zahl = (e: string | null) => vs.filter((v) => v.entscheidung === e).length;
            return (
              <li key={w.id}>
                <Link href={`/maerkte/recherche/${w.id}`} className={w.id === r.id ? "font-medium" : "text-teal-700 hover:underline"}>
                  {fuelle(tr.verlaufText, { datum: f.datumZeit(w.erstelltAm), name: w.gestartetVon, uebernommen: zahl("uebernommen"), verworfen: zahl("verworfen"), offen: zahl(null) })}
                </Link>
              </li>
            );
          })}
        </ul>
      </Karte>
    </div>
  );
}
