import Link from "next/link";
import { ExportDaten } from "@/components/export-daten";
import { exportDcf } from "@/lib/export/seiten/dcf";
import { exportKopf } from "@/lib/export/seiten/kopf";
import { Jahressaeulen } from "@/components/diagramme";
import { Formular } from "@/components/formular";
import { Begriff, Glossar, MitHerleitung, Unbekannt } from "@/components/herleitung";
import { Feld, Kachel, Kacheln, Karte, Leer, Seitenkopf, Tabelle, knopfKlasse, rechts, EINGABE_KLASSE } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { bewerteHaus } from "@/lib/bewertung";
import { isoDatum } from "@/lib/datum";
import { ladeRechengrundlage } from "@/lib/daten/portfolio";
import { ANNAHMEN, rechneDcf, sensitivitaet, type Annahme, type DcfAnnahmen } from "@/lib/dcf";
import { formatierer } from "@/lib/format";
import { dezimal, parseBetrag, type Decimal } from "@/lib/geld";
import { hausSummen } from "@/lib/kennzahlen";
import { jahresNettokaltmiete } from "@/lib/miete";
import { dcfLoeschen, dcfSpeichern } from "./aktionen";

const SCHRITTE = ["-1", "-0.5", "0", "0.5", "1"].map((s) => dezimal(s));

export default async function DcfSeite({ searchParams }: PageProps<"/dcf">) {
  const kontext = await pruefeZugriff("szenarien");
  const t = texte(kontext.mandant.sprache);
  const td = t.dcf;
  const f = formatierer(kontext.mandant);
  const stichtag = ansichtStichtag(kontext);
  const sp = await searchParams;
  const wert = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).trim() : "");

  const { haeuser } = await ladeRechengrundlage(kontext, { bereich: true });
  const liste = await kontext.db.haus.findMany({
    where: { id: { in: haeuser.map((h) => h.id) } },
    orderBy: [{ gesellschaft: { name: "asc" } }, { bezeichnung: "asc" }],
    select: { id: true, bezeichnung: true, gesellschaft: { select: { name: true } } },
  });
  if (liste.length === 0) {
    return (
      <div>
        <Seitenkopf titel={td.titel} beschreibung={td.beschreibung} />
        <Leer>{td.keine}</Leer>
      </div>
    );
  }
  // Ohne Auswahl: das erste Haus mit gespeicherter Rechnung, sonst das erste Haus
  const mitRechnung = wert("h") ? null : await kontext.db.dcfRechnung.findFirst({ where: { hausId: { in: liste.map((h) => h.id) } }, orderBy: { geaendertAm: "desc" }, select: { hausId: true } });
  const hausId = liste.find((h) => h.id === wert("h"))?.id ?? mitRechnung?.hausId ?? liste[0].id;
  const daten = haeuser.find((h) => h.id === hausId)!;
  const [haus, gespeicherte] = await Promise.all([
    kontext.db.haus.findFirst({
      where: { id: hausId },
      select: {
        id: true,
        bezeichnung: true,
        gutachten: { select: { id: true, stichtag: true, verkehrswert: true, bodenwert: true, gebaeudewert: true, gutachter: true } },
        verkehrswerte: { where: { gutachten: null }, select: { id: true, stichtag: true, wert: true, quelle: true } },
      },
    }),
    kontext.db.dcfRechnung.findMany({ where: { hausId }, orderBy: { geaendertAm: "desc" } }),
  ]);
  if (!haus) return null;

  const bewertung = bewerteHaus(
    haus.gutachten.map((g) => ({
      id: g.id,
      hausId,
      stichtag: isoDatum(g.stichtag),
      verkehrswert: dezimal(g.verkehrswert),
      bodenwert: g.bodenwert ? dezimal(g.bodenwert) : null,
      gebaeudewert: g.gebaeudewert ? dezimal(g.gebaeudewert) : null,
      gutachter: g.gutachter,
    })),
    haus.verkehrswerte.map((v) => ({ id: v.id, hausId, stichtag: isoDatum(v.stichtag), wert: dezimal(v.wert), quelle: v.quelle })),
    stichtag,
  );

  // Annahmen: Eingaben in der Adresse gehen vor, sonst gewählte bzw. jüngste gespeicherte Rechnung, sonst leer
  const geladen = gespeicherte.find((r) => r.id === wert("r")) ?? (sp.d ? null : (gespeicherte[0] ?? null));
  const fehler: string[] = [];
  const zahl = (k: Annahme): Decimal | null => {
    if (!sp.d) return geladen ? dezimal(geladen[k]) : null;
    const roh = wert(k);
    if (!roh) return null;
    try {
      return parseBetrag(roh.replace("%", ""), kontext.mandant.sprache);
    } catch {
      fehler.push(fuelle(td.ungueltig, { feld: td.felder[k] }));
      return null;
    }
  };
  const haltedauer = zahl("haltedauer");
  const n = haltedauer && haltedauer.isInteger() && haltedauer.greaterThanOrEqualTo(1) && haltedauer.lessThanOrEqualTo(30) ? haltedauer.toNumber() : null;
  if (haltedauer && n === null) fehler.push(fuelle(td.ungueltig, { feld: td.felder.haltedauer }));
  const a: DcfAnnahmen = {
    haltedauer: n,
    mietsteigerung: zahl("mietsteigerung"),
    mietausfall: zahl("mietausfall"),
    bewirtschaftung: zahl("bewirtschaftung"),
    instandhaltungQm: zahl("instandhaltungQm"),
    kostensteigerung: zahl("kostensteigerung"),
    diskontzins: zahl("diskontzins"),
    exitRendite: zahl("exitRendite"),
    verkaufskosten: zahl("verkaufskosten"),
    leerstandEinrechnen: sp.d ? wert("leer") === "1" : (geladen?.leerstandEinrechnen ?? true),
  };

  const s = hausSummen(daten, stichtag);
  const leerOhneErwartung = s.luecken.erwarteteMiete.fehlend;
  const grundlage = { sollMonat: s.sollMonat, erwartetLeerMonat: s.erwartetLeerMonat, leerOhneErwartung, flaeche: s.flaeche };
  const e = rechneDcf(grundlage, a);
  const sens = e.wert ? sensitivitaet(grundlage, a, SCHRITTE) : null;
  const vergleich = bewertung.aktuell;
  const abweichung = e.wert && vergleich && !vergleich.wert.isZero() ? e.wert.minus(vergleich.wert).dividedBy(vergleich.wert).times(100) : null;
  const schreiben = darf(kontext.rechte, "szenarien", "schreiben");
  const eingabe = (w: Decimal | number | null, stellen = 2) => (w === null ? "" : typeof w === "number" ? String(w) : f.eingabe(w, stellen));
  const zeige = (w: Decimal | null) => (w === null ? <Unbekannt t={t} /> : f.betragGanz(w));
  const fehlendText = e.fehlend.map((k) => td.felder[k]).join(", ");
  const jahrStart = Number(stichtag.slice(0, 4));

  return (
    <div className="max-w-6xl space-y-6">
      <ExportDaten
        modell={() =>
          exportDcf(
          {
            haus: haus.bezeichnung,
            stichtag,
            sollMonat: s.sollMonat,
            erwartetLeerMonat: s.erwartetLeerMonat,
            leerOhneErwartung,
            flaeche: s.flaeche,
            vergleich: vergleich ? { wert: vergleich.wert, stichtag: vergleich.stichtag, quelle: vergleich.quelle ?? null } : null,
            a,
            e,
            sens,
            rechnung: geladen && !sp.d ? geladen.name : null,
          },
          exportKopf(kontext),
          t,
          f,
        )}
      />
      <Seitenkopf titel={<Begriff k="DCF" t={t}>{td.titel}</Begriff>} beschreibung={td.beschreibung} />

      <form method="get" action="/dcf" className="flex flex-wrap items-end gap-3">
        <label className="block text-sm">
          <span className="font-medium text-slate-700">{td.haus}</span>
          <select name="h" defaultValue={hausId} className={EINGABE_KLASSE}>
            {liste.map((h) => (
              <option key={h.id} value={h.id}>
                {h.bezeichnung} · {h.gesellschaft.name}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={knopfKlasse("sekundaer")}>
          {td.hausWaehlen}
        </button>
        <Link href={`/haeuser/${hausId}`} className="pb-1.5 text-sm text-slate-600 hover:underline">
          {td.zurHaus} →
        </Link>
      </form>

      {fehler.length > 0 && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{fehler.join(" ")}</p>}

      <Karte titel={td.grundlage}>
        <Kacheln>
          <Kachel
            titel={<Begriff k="JNKM" t={t}>{td.jnkmVermietet}</Begriff>}
            wert={<MitHerleitung wert={f.betragGanz(e.jnkmVermietet)} herleitung={{ berechnung: td.jnkmVermietetFormel, werte: [[t.allgemein.monat, f.betrag(s.sollMonat)]], stichtag: f.datum(stichtag) }} t={t} />}
          />
          <Kachel
            titel={td.jnkmLeerstand}
            wert={
              <MitHerleitung
                wert={f.betragGanz(jahresNettokaltmiete(s.erwartetLeerMonat))}
                herleitung={{ berechnung: td.jnkmLeerstandFormel, stichtag: f.datum(stichtag), fehlt: leerOhneErwartung > 0 ? [fuelle(td.leerOhne, { anzahl: leerOhneErwartung })] : undefined }}
                t={t}
              />
            }
            unter={leerOhneErwartung > 0 ? <span className="text-amber-700">{fuelle(td.leerOhne, { anzahl: leerOhneErwartung })}</span> : undefined}
          />
          <Kachel titel={td.flaeche} wert={f.flaeche(s.flaeche)} />
          <Kachel
            titel={td.vergleichswert}
            wert={vergleich ? f.betragGanz(vergleich.wert) : <Unbekannt t={t} grund={td.keinVergleich} />}
            unter={vergleich ? `${t.allgemein.stichtag} ${f.datum(vergleich.stichtag)}${vergleich.quelle ? ` · ${vergleich.quelle}` : ""}` : undefined}
          />
        </Kacheln>
      </Karte>

      <Karte titel={td.annahmen}>
        <form method="get" action="/dcf" className="space-y-4">
          <input type="hidden" name="h" value={hausId} />
          <input type="hidden" name="d" value="1" />
          <p className="text-xs text-slate-500">{td.annahmenHinweis}</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {ANNAHMEN.map((k) => {
              const glossar = k === "diskontzins" ? "Diskontzins" : k === "exitRendite" ? "ExitRendite" : k === "mietausfall" ? "Mietausfall" : k === "bewirtschaftung" ? "Bewirtschaftungskosten" : null;
              return (
                <Feld
                  key={k}
                  name={k}
                  label={glossar ? <Begriff k={glossar} t={t}>{td.felder[k]}</Begriff> : td.felder[k]}
                  wert={eingabe(a[k] as Decimal | number | null)}
                  inputMode={k === "haltedauer" ? "numeric" : "decimal"}
                  hinweis={td.hinweise[k]}
                />
              );
            })}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="leer" value="1" defaultChecked={a.leerstandEinrechnen} className="h-4 w-4" />
            {td.leerstandEinrechnen}
          </label>
          <button type="submit" className={knopfKlasse("primaer")}>
            {td.berechnen}
          </button>
        </form>
      </Karte>

      <div>
        <h2 className="mb-1 text-lg font-semibold">{td.ergebnis}</h2>
        <p className="mb-3 text-xs text-slate-500">
          {haus.bezeichnung} · {t.allgemein.stichtag} {f.datum(stichtag)} · {td.ohneFinanzierung}
        </p>
        {e.fehlend.length > 0 && <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{fuelle(td.fehlend, { liste: fehlendText })}</p>}
        {e.unvollstaendig && <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{fuelle(td.unvollstaendig, { anzahl: leerOhneErwartung })}</p>}
        <Kacheln>
          <Kachel
            titel={<Begriff k="DCF" t={t}>{td.kachelWert}</Begriff>}
            wert={
              e.wert ? (
                <MitHerleitung
                  wert={f.betragGanz(e.wert)}
                  herleitung={{
                    berechnung: fuelle(td.wertFormel, { n: a.haltedauer ?? "N" }),
                    werte: [
                      [td.summeBarwerte, f.betrag(e.summeBarwerte)],
                      [td.verkaufBarwert, f.betrag(e.verkaufBarwert)],
                    ],
                    stichtag: f.datum(stichtag),
                    hinweis: e.unvollstaendig ? fuelle(td.unvollstaendig, { anzahl: leerOhneErwartung }) : td.ohneFinanzierung,
                  }}
                  t={t}
                />
              ) : (
                <Unbekannt t={t} grund={fehlendText || undefined} />
              )
            }
          />
          <Kachel
            titel={td.kachelVergleich}
            ton={abweichung ? (abweichung.isNegative() ? "warnung" : "gut") : undefined}
            wert={
              abweichung ? (
                <MitHerleitung
                  wert={f.prozent(abweichung, 1)}
                  herleitung={{ berechnung: td.vergleichFormel, werte: [[td.vergleichswert, f.betrag(vergleich!.wert)]], stichtag: f.datum(vergleich!.stichtag), quelle: vergleich!.quelle ?? undefined }}
                  t={t}
                />
              ) : (
                <Unbekannt t={t} grund={vergleich ? undefined : td.keinVergleich} />
              )
            }
          />
          <Kachel
            titel={<Begriff k="NettoAnfangsrendite" t={t}>{td.kachelNar}</Begriff>}
            wert={e.nettoanfangsrendite ? <MitHerleitung wert={f.prozent(e.nettoanfangsrendite, 2)} herleitung={{ berechnung: td.narFormel, werte: [[td.spalten.reinertrag, f.betrag(e.jahre[0].reinertrag)]] }} t={t} /> : <Unbekannt t={t} />}
          />
          <Kachel
            titel={<Begriff k="Rohertrag" t={t}>{td.kachelFaktor}</Begriff>}
            wert={e.faktor ? <MitHerleitung wert={f.faktor(e.faktor, 1)} herleitung={{ berechnung: td.faktorFormel, werte: [[td.spalten.rohertrag, f.betrag(e.rohertrag1)]] }} t={t} /> : <Unbekannt t={t} />}
          />
          <Kachel titel={td.kachelAnteil} wert={e.anteilVerkauf ? f.prozent(e.anteilVerkauf, 1) : <Unbekannt t={t} />} />
        </Kacheln>
      </div>

      {e.jahre.length > 0 && (
        <>
          <Karte titel={td.tabelle}>
            <Tabelle>
              <thead>
                <tr>
                  <th>{td.spalten.jahr}</th>
                  <th className={rechts}>
                    <Begriff k="Rohertrag" t={t}>{td.spalten.rohertrag}</Begriff>
                  </th>
                  <th className={rechts}>{td.spalten.mietausfall}</th>
                  <th className={rechts}>{td.spalten.bewirtschaftung}</th>
                  <th className={rechts}>{td.spalten.instandhaltung}</th>
                  <th className={rechts}>
                    <Begriff k="Reinertrag" t={t}>{td.spalten.reinertrag}</Begriff>
                  </th>
                  <th className={rechts}>{td.spalten.abzinsung}</th>
                  <th className={rechts}>{td.spalten.barwert}</th>
                </tr>
              </thead>
              <tbody>
                {e.jahre.map((j) => (
                  <tr key={j.jahr} data-dcf-jahr={j.jahr}>
                    <td>
                      {j.jahr} <span className="text-xs text-slate-500">({jahrStart + j.jahr - 1}/{String(jahrStart + j.jahr).slice(2)})</span>
                    </td>
                    <td className={rechts}>{f.betragGanz(j.rohertrag)}</td>
                    <td className={rechts}>−{f.betragGanz(j.mietausfall)}</td>
                    <td className={rechts}>−{f.betragGanz(j.bewirtschaftung)}</td>
                    <td className={rechts}>−{f.betragGanz(j.instandhaltung)}</td>
                    <td className={`${rechts} font-medium`}>{f.betragGanz(j.reinertrag)}</td>
                    <td className={rechts}>{f.faktor(j.abzinsung, 4)}</td>
                    <td className={rechts}>{f.betragGanz(j.barwert)}</td>
                  </tr>
                ))}
                <tr className="bg-slate-50">
                  <td colSpan={5}>
                    {fuelle(td.verkaufZeile, { n: a.haltedauer! })}
                    <div className="text-xs text-slate-500">
                      {fuelle(td.verkaufHerleitung, {
                        n1: a.haltedauer! + 1,
                        reinertrag: f.betragGanz(e.reinertragExit),
                        rendite: f.prozent(a.exitRendite, 2),
                        wert: f.betragGanz(e.verkaufswert),
                        kosten: `${f.betragGanz(e.verkaufskosten)} (${f.prozent(a.verkaufskosten, 2)})`,
                      })}
                    </div>
                  </td>
                  <td className={`${rechts} font-medium`}>{f.betragGanz(e.verkaufNetto)}</td>
                  <td className={rechts}>{f.faktor(e.jahre[e.jahre.length - 1].abzinsung, 4)}</td>
                  <td className={rechts}>{f.betragGanz(e.verkaufBarwert)}</td>
                </tr>
                <tr className="font-semibold">
                  <td colSpan={7}>{td.summe}</td>
                  <td className={rechts} data-dcf-wert>
                    {zeige(e.wert)}
                  </td>
                </tr>
              </tbody>
            </Tabelle>
          </Karte>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <Karte titel={td.diagramm}>
              <Jahressaeulen jahre={e.jahre.map((j) => ({ jahr: jahrStart + j.jahr - 1, wert: j.reinertrag }))} format={(w) => f.betragGanz(w)} formatKurz={(w) => f.betragKurz(w)} legende={td.legende} />
            </Karte>
            {sens && (
              <Karte titel={td.sensitivitaet}>
                <p className="mb-3 text-xs text-slate-500">{td.sensitivitaetHinweis}</p>
                <Tabelle>
                  <thead>
                    <tr>
                      <th>
                        <Begriff k="Diskontzins" t={t}>{td.kurz.diskontzins}</Begriff> \ <Begriff k="ExitRendite" t={t}>{td.kurz.exitRendite}</Begriff>
                      </th>
                      {sens[0].map((z) => (
                        <th key={z.exitRendite.toString()} className={rechts}>
                          {f.prozent(z.exitRendite, 2)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {sens.map((zeile, i) => (
                      <tr key={zeile[0].diskontzins.toString()}>
                        <th className="text-left font-medium">{f.prozent(zeile[0].diskontzins, 2)}</th>
                        {zeile.map((z, j) => (
                          <td key={j} className={`${rechts} ${i === 2 && j === 2 ? "bg-teal-50 font-semibold" : ""}`}>
                            {z.wert ? f.betragKurz(z.wert) : t.allgemein.unbekannt}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </Tabelle>
              </Karte>
            )}
          </div>
        </>
      )}

      <Karte titel={td.gespeichert}>
        {gespeicherte.length === 0 ? (
          <Leer>{td.keineGespeichert}</Leer>
        ) : (
          <Tabelle>
            <tbody>
              {gespeicherte.map((r) => (
                <tr key={r.id} className={r.id === geladen?.id ? "bg-teal-50" : undefined}>
                  <td>
                    <Link href={`/dcf?h=${hausId}&r=${r.id}`} className="font-medium hover:underline">
                      {r.name}
                    </Link>
                    {r.notiz && <div className="text-xs text-slate-500">{r.notiz}</div>}
                  </td>
                  <td className="whitespace-nowrap text-xs text-slate-500">{fuelle(td.stand, { datum: f.datum(isoDatum(r.geaendertAm)) })}</td>
                  <td className="text-xs">
                    {td.kurz.diskontzins} {f.prozent(dezimal(r.diskontzins), 2)} · {td.kurz.exitRendite} {f.prozent(dezimal(r.exitRendite), 2)}
                  </td>
                  <td className="text-right">{schreiben && <Formular aktion={dcfLoeschen.bind(null, hausId, r.id)} absenden={t.allgemein.loeschen} bestaetigen={td.loeschenFrage} inline />}</td>
                </tr>
              ))}
            </tbody>
          </Tabelle>
        )}
        {schreiben && e.fehlend.length === 0 && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            <Formular aktion={dcfSpeichern.bind(null, hausId)} absenden={td.speichern} className="flex flex-wrap items-end gap-3">
              {ANNAHMEN.map((k) => (
                <input key={k} type="hidden" name={k} value={eingabe(a[k] as Decimal | number | null, 4)} />
              ))}
              <input type="hidden" name="leer" value={a.leerstandEinrechnen ? "1" : "0"} />
              <div className="w-64">
                <Feld name="name" label={td.speichernName} pflicht wert={geladen?.name} />
              </div>
              <div className="w-96 max-w-full">
                <Feld name="notiz" label={td.notiz} wert={geladen?.notiz} />
              </div>
            </Formular>
          </div>
        )}
      </Karte>

      <Glossar begriffe={["DCF", "JNKM", "Rohertrag", "Reinertrag", "Mietausfall", "Bewirtschaftungskosten", "Diskontzins", "ExitRendite", "NettoAnfangsrendite"]} t={t} />
    </div>
  );
}
