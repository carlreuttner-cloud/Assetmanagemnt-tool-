import { artText, MinderungMarke } from "@/components/mietaenderungen";
import { ladeMietaenderungen } from "@/lib/daten/mietaenderungen";
import { laufendeMinderung, letzteMietaenderung } from "@/lib/mietaenderung";
import Link from "next/link";
import { ExportDaten } from "@/components/export-daten";
import { exportKopf } from "@/lib/export/seiten/kopf";
import { exportIndexmieten } from "@/lib/export/seiten/vermietungslisten";
import { Formular } from "@/components/formular";
import { IndexStatus, NeueMiete } from "@/components/indexmiete";
import { Feld, Felder, Karte, Leer, Seitenkopf, Tabelle, rechts } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { formatMonat, isoDatum } from "@/lib/datum";
import { ladeIndexmieten } from "@/lib/daten/indexmieten";
import { formatierer } from "@/lib/format";
import { vpiAbrufEingerichtet } from "@/lib/vpi-abruf";
import { vpiAbrufen, vpiImportieren } from "./aktionen";

export default async function IndexmietenSeite() {
  const kontext = await pruefeZugriff("mieter");
  const t = texte(kontext.mandant.sprache);
  const f = formatierer(kontext.mandant);
  const ti = t.indexmieten;
  const tt = ti.tabelle;
  const stichtag = ansichtStichtag(kontext);
  const schreiben = darf(kontext.rechte, "mieter", "schreiben");
  const { zeilen, werte } = await ladeIndexmieten(kontext, stichtag);
  // Letzte Mietänderung laut Mieterlisten bei der Ausgangsmiete (befristete Minderungen zählen nicht)
  const mvs = await kontext.db.mietverhaeltnis.findMany({ where: { id: { in: zeilen.map((z) => z.id) } }, select: { id: true, einheitId: true, beginn: true, ende: true } });
  const aenderungen = await ladeMietaenderungen(kontext, mvs.map((m) => ({ id: m.id, einheitId: m.einheitId, beginn: isoDatum(m.beginn), ende: isoDatum(m.ende), indexmiete: true })));
  const reihen = [...new Set(werte.map((w) => w.basisjahr))].sort((a, b) => b - a).map((jahr) => {
    const r = werte.filter((w) => w.basisjahr === jahr);
    return { jahr, letzter: r[r.length - 1], anzahl: r.length, juengste: r.slice(-13).reverse() };
  });
  const rang = { faellig: 0, unbekannt: 1, wartefrist: 2, schwelleNichtErreicht: 3 } as const;
  zeilen.sort((a, b) => rang[a.ergebnis.art === "unbekannt" ? "unbekannt" : a.ergebnis.status] - rang[b.ergebnis.art === "unbekannt" ? "unbekannt" : b.ergebnis.status]);

  return (
    <div className="space-y-6">
      {zeilen.length > 0 && <ExportDaten modell={() =>
          exportIndexmieten(zeilen, exportKopf(kontext), t, f)} />}
      <Seitenkopf titel={ti.titel} beschreibung={ti.beschreibung} />

      <Karte titel={`${ti.titel} (${zeilen.length})`}>
        {zeilen.length === 0 ? (
          <Leer>{ti.keine}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tt.vertrag}</th>
                <th className={rechts}>{tt.miete}</th>
                <th className={rechts}>{tt.basis}</th>
                <th className={rechts}>{tt.aktuell}</th>
                <th className={rechts}>{tt.aenderung}</th>
                <th className={rechts}>{tt.schwelle}</th>
                <th className={rechts}>{tt.neueMiete}</th>
                <th className={rechts}>{tt.neueJahresmiete}</th>
                <th>{tt.status}</th>
                <th>{tt.wirksam}</th>
              </tr>
            </thead>
            <tbody>
              {zeilen.map((z) => {
                const e = z.ergebnis;
                const r = z.regel;
                return (
                  <tr key={z.id} data-indexmiete={z.einheit}>
                    <td>
                      <Link href={`/mieter/vertraege/${z.id}#indexmiete`} className="font-medium hover:underline">
                        {z.mieter}
                      </Link>
                      <div className="text-xs text-slate-500">
                        {z.haus} · {z.einheit} ({t.einheitArten[z.einheitArt]})
                      </div>
                    </td>
                    <td className={rechts}>
                      {f.betrag(r.miete)}
                      <div className="text-xs text-slate-500">
                        {t.allgemein.jahr} {f.jahresmiete(r.miete)}
                      </div>
                      {(() => {
                        const c = letzteMietaenderung(aenderungen.get(z.id) ?? [], stichtag);
                        const m = laufendeMinderung(aenderungen.get(z.id) ?? [], stichtag);
                        return (
                          <div className="text-xs font-normal text-slate-500" data-letzte-mietaenderung>
                            {t.mietaenderungen.letzte}:{" "}
                            {c ? fuelle(t.mietaenderungen.letzteText, { datum: f.datum(c.datum), von: f.betrag(c.von), auf: f.betrag(c.auf), art: artText(c, t) }) : fuelle(t.mietaenderungen.letzteKeine, { datum: f.datum(r.beginn) })}
                            {m && (
                              <div className="mt-0.5">
                                <MinderungMarke m={m} t={t} f={f} />
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td className={rechts}>
                      {e.art === "berechnet" ? f.zahl(e.basis.wert, 1) : "–"}
                      <div className="text-xs text-slate-500">{r.basisMonat ? formatMonat(r.basisMonat, f.sprache) : t.allgemein.unbekannt}</div>
                    </td>
                    <td className={rechts}>
                      {e.art === "berechnet" ? f.zahl(e.aktuell.wert, 1) : "–"}
                      <div className="text-xs text-slate-500">{e.art === "berechnet" ? formatMonat(e.aktuell.monat, f.sprache) : ""}</div>
                    </td>
                    <td className={rechts}>{e.art === "berechnet" ? f.prozent(e.aenderungProzent, 2) : "–"}</td>
                    <td className={rechts}>{r.schwelle === null ? "–" : `${f.zahl(r.schwelle, 1)} ${r.schwelleArt ? ti.schwelleArten[r.schwelleArt] : ""}`}</td>
                    <td className={rechts}>
                      <NeueMiete e={e} regel={r} t={t} f={f} />
                    </td>
                    <td className={rechts}>{e.art === "berechnet" ? f.jahresmiete(e.neueMiete) : "–"}</td>
                    <td>
                      <IndexStatus e={e} t={t} />
                    </td>
                    <td className="text-xs">
                      {e.art === "berechnet" ? (
                        <>
                          {f.datum(e.wirksamAb)}
                          <div className="text-slate-500">
                            {tt.fruehestens} {f.datum(e.fruehestens)}
                          </div>
                        </>
                      ) : (
                        "–"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabelle>
        )}
      </Karte>

      <Karte titel={ti.vpi}>
        <p className="mb-3 text-xs text-slate-500">{ti.vpiHinweis}</p>
        {reihen.length === 0 ? (
          <Leer>{ti.keineWerte}</Leer>
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            {reihen.map((r) => (
              <div key={r.jahr} data-vpi-reihe={r.jahr}>
                <div className="text-sm font-semibold">
                  {ti.basisjahr} {fuelle(ti.basisjahrText, { jahr: r.jahr })}
                </div>
                <div className="mb-2 text-xs text-slate-500">
                  {ti.letzterWert}: {f.zahl(r.letzter.wert, 1)} ({formatMonat(r.letzter.monat, f.sprache)}) · {ti.quelle}: {r.letzter.quelle} · {fuelle(ti.abgerufen, { datum: f.datum(r.letzter.abgerufenAm) })}
                </div>
                <Tabelle>
                  <thead>
                    <tr>
                      <th>{ti.stand}</th>
                      <th className={rechts}>{ti.vpi}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.juengste.map((w) => (
                      <tr key={w.monat}>
                        <td>{formatMonat(w.monat, f.sprache)}</td>
                        <td className={rechts}>{f.zahl(w.wert, 1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </Tabelle>
              </div>
            ))}
          </div>
        )}

        {schreiben && (
          <div className="mt-6 space-y-6 border-t border-slate-100 pt-4">
            <div>
              <p className="mb-2 text-xs text-slate-500">{vpiAbrufEingerichtet() ? ti.abrufenHinweis : ti.nichtEingerichtet}</p>
              {vpiAbrufEingerichtet() && <Formular aktion={vpiAbrufen} absenden={ti.abrufen} art="sekundaer" laeuftText={ti.laeuft} />}
            </div>
            <details>
              <summary className="cursor-pointer text-sm font-medium text-slate-700">{ti.importTitel}</summary>
              <p className="mt-2 mb-3 text-xs text-slate-500">{ti.importHinweis}</p>
              <Formular aktion={vpiImportieren} absenden={ti.importieren}>
                <label className="block text-sm">
                  <span className="font-medium text-slate-700">{ti.csv}</span>
                  <textarea name="csv" required rows={8} className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs" />
                </label>
                <Felder>
                  <Feld name="basisjahr" label={ti.importBasisjahr} inputMode="numeric" platzhalter="2020" />
                  <Feld name="quelle" label={ti.importQuelle} wert={ti.importQuelleStandard} />
                </Felder>
              </Formular>
            </details>
          </div>
        )}
      </Karte>
    </div>
  );
}
