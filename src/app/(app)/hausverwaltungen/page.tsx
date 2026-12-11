import { Liniendiagramm } from "@/components/diagramme";
import { Formular } from "@/components/formular";
import { Begriff, MitHerleitung } from "@/components/herleitung";
import { Bearbeitbar } from "@/components/bearbeitbar";
import { bearbeitenFuer } from "@/lib/daten/bearbeiten";
import { Feld, Felder, Karte, Leer, MieteZelle, Seitenkopf, Tabelle, Textfeld, rechts } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { bereichsSicht } from "@/lib/auth/auswahl";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { idFilter } from "@/lib/auth/sichtbarkeit";
import { ladeHausBestand, ladeHausverwaltungen, ladeZuordnungen } from "@/lib/daten/hausverwaltung";
import { ladeMietverlaufJeHaus, ladeStandSummen } from "@/lib/daten/mieterstand";
import { linienStil } from "@/lib/farben";
import { formatierer } from "@/lib/format";
import { dezimal, type Decimal } from "@/lib/geld";
import { entwicklung, haeuserAm } from "@/lib/hausverwaltung";
import { formatMonat, isoDatum, monatsende, monatsNummer, plusMonate, type IsoDatum } from "@/lib/datum";
import { hvMietentwicklung, monatsTage, vergleichZwoelfMonate } from "@/lib/hv-mietentwicklung";
import { MIETVERLAUF_ZEITRAEUME, zeitraumAb, type MietverlaufZeitraum } from "@/lib/mietverlauf";
import { JnkmDiagramm, type JnkmReihe } from "./jnkm-diagramm";
import { LinienZeichen } from "@/components/linien-diagramm";
import { hausverwaltungSpeichern } from "./aktionen";
import { geteilteReihen } from "./ton";
import { ExportDaten } from "@/components/export-daten";
import { exportHvJnkm } from "@/lib/export/seiten/entwicklung";
import { exportKopf } from "@/lib/export/seiten/kopf";

export default async function HausverwaltungenSeite() {
  const kontext = await pruefeZugriff("haeuser");
  const t = texte(kontext.mandant.sprache);
  const th = t.hausverwaltungen;
  const f = formatierer(kontext.mandant);
  const stichtag = ansichtStichtag(kontext);
  const schreiben = darf(kontext.rechte, "haeuser", "schreiben");
  const sicht = await bereichsSicht(kontext);
  const [verwaltungen, zuordnungen, staende, haeuser, mietStaende] = await Promise.all([
    ladeHausverwaltungen(kontext),
    ladeZuordnungen(kontext),
    ladeStandSummen(kontext, idFilter(sicht.hausIds)),
    kontext.db.haus.findMany({ where: { id: idFilter(sicht.hausIds) }, select: { id: true, bezeichnung: true, kaufdatum: true } }),
    ladeMietverlaufJeHaus(kontext, idFilter(sicht.hausIds)),
  ]);
  const hausName = new Map(haeuser.map((h) => [h.id, h.bezeichnung]));
  const zeilen = await Promise.all(
    verwaltungen.map(async (v) => {
      const ids = haeuserAm(zuordnungen, v.id, stichtag).filter((id) => hausName.has(id));
      const bestand = await ladeHausBestand(kontext, ids, stichtag);
      const flaeche = bestand.reduce((s, h) => s.plus(h.flaeche), dezimal(0));
      const leerFlaeche = bestand.reduce((s, h) => s.plus(h.leerFlaeche), dezimal(0));
      const leere = bestand.flatMap((h) => h.leere);
      const ohneErwartet = leere.filter((l) => !l.erwarteteMiete).length;
      const entgangen = leere.reduce((s, l) => s.plus(l.erwarteteMiete ?? 0), dezimal(0));
      return { v, ids, einheiten: bestand.reduce((s, h) => s + h.einheiten, 0), flaeche, leerFlaeche, quote: flaeche.isZero() ? null : leerFlaeche.dividedBy(flaeche).times(100), leere: leere.length, entgangen, ohneErwartet };
    }),
  );
  const stil = (i: number) => linienStil(i);
  const reihen = verwaltungen.flatMap((v, i) =>
    geteilteReihen(
      v.name,
      stil(i).farbe,
      entwicklung(staende, { zuordnungen, hausverwaltungId: v.id }).map((p) => ({ x: p.stichtag, y: p.summen.leerQuote.wert, nurLeerstand: p.nurLeerstand })),
      t.mieterstand.arten.NUR_LEERSTAND,
      { gruppe: v.id, symbol: stil(i).symbol },
    ),
  );

  // Entwicklung der Jahresnettokaltmiete (Soll) je Hausverwaltung, Monat für Monat
  const tj = th.jnkm;
  const kaufdatum = new Map(haeuser.map((h) => [h.id, isoDatum(h.kaufdatum)]));
  const ersterStand = mietStaende.map((s) => s.stichtag).filter((d) => d <= stichtag).sort()[0] ?? null;
  const monate = monatsTage(ersterStand, stichtag);
  const ab = Object.fromEntries(MIETVERLAUF_ZEITRAEUME.map((z) => [z, zeitraumAb(z, stichtag)])) as Record<MietverlaufZeitraum, IsoDatum | null>;
  const mitVorzeichen = (w: Decimal | null) => (w === null ? tj.unbekannt : `${w.greaterThan(0) ? "+" : ""}${f.prozent(w, 1)}`);
  const jnkm = verwaltungen.map((v, i) => {
    const verlauf = hvMietentwicklung(mietStaende, { zuordnungen, hausverwaltungId: v.id, stichtag, kaufdatum, tage: monate });
    const basisMonat = Object.fromEntries(
      MIETVERLAUF_ZEITRAEUME.map((z) => [z, verlauf.find((p) => (!ab[z] || p.tag >= ab[z]!) && p.jnkm !== null)?.tag ?? null]),
    ) as Record<MietverlaufZeitraum, IsoDatum | null>;
    const reihe: JnkmReihe = {
      id: v.id,
      name: v.name,
      ...stil(i),
      punkte: verlauf.map((p) => ({
        // gleichmäßige Abstände: im laufenden Monat (gerechnet zum Stichtag) am Monatsende zeichnen
        x: monatsende(monatsNummer(p.tag)),
        eur: p.jnkm?.toFixed() ?? null,
        start: Object.fromEntries(MIETVERLAUF_ZEITRAEUME.map((z) => [z, p.zumStart[z]?.toFixed() ?? null])) as Record<MietverlaufZeitraum, string | null>,
        vorjahr: p.zumVorjahr?.toFixed() ?? null,
        kopf: [v.name, fuelle(tj.monat, { monat: formatMonat(p.tag, f.sprache) }), fuelle(tj.wert, { wert: p.jnkm ? f.betrag(p.jnkm) : tj.unbekannt })],
        startText: Object.fromEntries(
          MIETVERLAUF_ZEITRAEUME.map((z) => [z, fuelle(tj.zumStart, { monat: basisMonat[z] ? formatMonat(basisMonat[z]!, f.sprache) : tj.unbekannt, wert: mitVorzeichen(p.zumStart[z]) })]),
        ) as Record<MietverlaufZeitraum, string>,
        vorjahrText: fuelle(tj.zumVorjahr, { wert: mitVorzeichen(p.zumVorjahr) }),
        kurz: {
          eur: p.jnkm ? f.betrag(p.jnkm) : tj.unbekannt,
          vorjahr: mitVorzeichen(p.zumVorjahr),
          start: Object.fromEntries(MIETVERLAUF_ZEITRAEUME.map((z) => [z, mitVorzeichen(p.zumStart[z])])) as Record<MietverlaufZeitraum, string>,
        },
        fuss: [
          fuelle(tj.haeuser, { mit: p.haeuserMitWert, gesamt: p.haeuser }),
          !p.stichtagVon ? tj.quelleKeine : p.stichtagVon === p.stichtagBis ? fuelle(tj.quelleEine, { von: f.datum(p.stichtagVon) }) : fuelle(tj.quelle, { von: f.datum(p.stichtagVon), bis: f.datum(p.stichtagBis) }),
          ...(p.unvollstaendig && p.jnkm ? [tj.unvollstaendig] : []),
        ],
        unvollstaendig: p.unvollstaendig,
      })),
    };
    return { v, reihe, verlauf, vergleich: vergleichZwoelfMonate(verlauf, stichtag) };
  });
  const monatJetzt = formatMonat(stichtag, f.sprache);
  const monatVorher = formatMonat(plusMonate(stichtag, -12), f.sprache);
  const mitJnkm = jnkm.some((j) => j.reihe.punkte.some((p) => p.eur !== null));
  const jnkmHerleitung = (m: NonNullable<(typeof jnkm)[number]["vergleich"]["aktuell"]>) => ({
    berechnung: tj.herleitungWert,
    werte: [[tj.herleitungHaeuser, `${m.haeuserMitWert} / ${m.haeuser}`]] as Array<[string, string]>,
    quelle: m.stichtagVon ? (m.stichtagVon === m.stichtagBis ? fuelle(tj.quelleEine, { von: f.datum(m.stichtagVon) }) : fuelle(tj.quelle, { von: f.datum(m.stichtagVon), bis: f.datum(m.stichtagBis) })) : tj.quelleKeine,
    stichtag: f.datum(m.tag),
    fehlt: m.haeuser > m.haeuserMitWert ? [fuelle(tj.fehltHaeuser, { anzahl: m.haeuser - m.haeuserMitWert })] : undefined,
  });
  const diagrammTexte = t.diagramm;

  const bh = await bearbeitenFuer(kontext, "Hausverwaltung", verwaltungen.map((v) => v.id));

  return (
    <div className="max-w-6xl space-y-6">
      {verwaltungen.length > 0 && (
        <ExportDaten
          modell={() =>
          exportHvJnkm(
            {
              stichtag,
              monate,
              verwaltungen: zeilen.map((z, i) => ({ name: z.v.name, verlauf: jnkm[i].verlauf, einheiten: z.einheiten, leere: z.leere, flaeche: z.flaeche, leerFlaeche: z.leerFlaeche, quote: z.quote, entgangen: z.entgangen, ohneErwartet: z.ohneErwartet })),
            },
            exportKopf(kontext),
            t,
            f,
          )}
        />
      )}
      <Seitenkopf titel={t.navigation.hausverwaltungen} beschreibung={t.seiten.hausverwaltungen} />
      <Karte titel={t.navigation.hausverwaltungen}>
        {verwaltungen.length === 0 ? (
          <Leer>{th.keine}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{th.name}</th>
                <th>{th.haeuserAktuell}</th>
                <th className={rechts}>{th.einheiten}</th>
                <th className={rechts}>{th.leerstand}</th>
                <th className={rechts}>{th.spalten.entgangenMonat}</th>
              </tr>
            </thead>
            <tbody>
              {zeilen.map((z) => (
                <tr key={z.v.id} data-hausverwaltung={z.v.name}>
                  <td>
                    <Bearbeitbar tabelle="Hausverwaltung" id={z.v.id} feld="name" wert={z.v.name} darf={bh.darf} quellen={bh.quellen} t={t} f={f} href={`/hausverwaltungen/${z.v.id}`} linkKlasse="font-medium hover:underline" />
                    {z.v.ansprechpartner && (
                      <div className="text-xs text-slate-500">
                        <Bearbeitbar tabelle="Hausverwaltung" id={z.v.id} feld="ansprechpartner" wert={z.v.ansprechpartner} darf={bh.darf} quellen={bh.quellen} t={t} f={f} />
                      </div>
                    )}
                  </td>
                  <td className="text-sm">{z.ids.map((id) => hausName.get(id)).join(", ") || "–"}</td>
                  <td className={rechts}>{z.einheiten}</td>
                  <td className={rechts}>
                    <MitHerleitung
                      ausrichtung="rechts"
                      t={t}
                      wert={`${z.leere} · ${f.prozent(z.quote, 1)}`}
                      herleitung={{ berechnung: t.mieterstand.herleitung.leerQuote, werte: [[t.mieterstand.summen.leerFlaeche, f.flaeche(z.leerFlaeche)], [t.mieterstand.summen.flaeche, f.flaeche(z.flaeche)]], stichtag: f.datum(stichtag) }}
                    />
                  </td>
                  <td className={rechts}>
                    <MieteZelle monat={f.betrag(z.entgangen)} jahr={f.jahresmiete(z.entgangen)} />
                    {z.ohneErwartet > 0 && <div className="text-xs text-amber-700">{`${z.ohneErwartet} × ${th.keineErwartete} (${t.allgemein.unvollstaendig})`}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </Tabelle>
        )}
      </Karte>

      {reihen.some((r) => r.punkte.length > 0) && (
        <Karte titel={th.entwicklungVergleich}>
          <p className="mb-3 text-xs text-slate-500">{th.entwicklungVergleichBeschreibung}</p>
          <Liniendiagramm reihen={reihen} formatY={(w) => f.prozent(w, 1)} formatX={(d) => f.datum(d).slice(3)} ab0 achse={{ art: "prozent", stellen: 1 }} auswahl="hausverwaltungen" sprache={f.sprache} />
          <p className="mt-2 text-xs text-slate-500">
            {th.lueckeHinweis} {th.gestricheltHinweis} {th.legendeHinweis}
          </p>
        </Karte>
      )}

      {verwaltungen.length > 0 && (
        <Karte titel={tj.titel}>
          <p className="mb-3 text-xs text-slate-500">
            <Begriff k="JNKM" t={t} /> {tj.beschreibung}
          </p>
          <div data-jnkm-karte>
            {mitJnkm ? (
              <JnkmDiagramm
                reihen={jnkm.map((j) => j.reihe)}
                ab={ab}
                xTexte={Object.fromEntries(monate.map((m) => [monatsende(monatsNummer(m)), formatMonat(m, f.sprache)]))}
                sprache={f.sprache}
                waehrung={f.waehrung}
                texte={{ darstellung: tj.darstellung, ansichten: tj.ansichten, zeitraum: tj.zeitraum, zeitraeume: tj.zeitraeume, achse: tj.achse, keineDaten: tj.keineDaten }}
                diagrammTexte={diagrammTexte}
              />
            ) : (
              <Leer>{tj.keineDaten}</Leer>
            )}
          </div>
          {mitJnkm && (
            <>
              <p className="mt-2 text-xs text-slate-500">
                {tj.prozentHinweis} {tj.lueckeHinweis} {th.legendeHinweis}
              </p>
              <div className="mt-4">
                <Tabelle>
                  <thead>
                    <tr>
                      <th>{tj.tabelle.name}</th>
                      <th className={rechts}>{fuelle(tj.tabelle.aktuell, { monat: monatJetzt })}</th>
                      <th className={rechts}>{fuelle(tj.tabelle.vorher, { monat: monatVorher })}</th>
                      <th className={rechts}>{tj.tabelle.differenz}</th>
                      <th className={rechts}>{tj.tabelle.prozent}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {jnkm.map(({ v, reihe, vergleich: z }) => (
                      <tr key={v.id} data-jnkm-zeile={v.name}>
                        <td>
                          <span className="inline-flex items-center gap-1.5">
                            <LinienZeichen farbe={reihe.farbe} symbol={reihe.symbol} />
                            {v.name}
                          </span>
                        </td>
                        {[z.aktuell, z.vorher].map((m, k) => (
                          <td key={k} className={rechts} data-sortwert={m?.jnkm?.toFixed() ?? ""}>
                            {m?.jnkm ? (
                              <MitHerleitung ausrichtung="rechts" t={t} wert={`${f.betrag(m.jnkm)}${m.unvollstaendig ? " *" : ""}`} herleitung={jnkmHerleitung(m)} />
                            ) : (
                              <span className="text-slate-500">{t.allgemein.unbekannt}</span>
                            )}
                          </td>
                        ))}
                        <td className={rechts} data-sortwert={z.differenz?.toFixed() ?? ""}>
                          {z.differenz ? (
                            <MitHerleitung
                              ausrichtung="rechts"
                              t={t}
                              wert={`${z.differenz.greaterThan(0) ? "+" : ""}${f.betrag(z.differenz)}`}
                              herleitung={{ berechnung: tj.herleitungVeraenderung, werte: [[fuelle(tj.tabelle.aktuell, { monat: monatJetzt }), f.betrag(z.aktuell!.jnkm)], [fuelle(tj.tabelle.vorher, { monat: monatVorher }), f.betrag(z.vorher!.jnkm)]], stichtag: `${f.datum(z.vorher!.tag)} / ${f.datum(z.aktuell!.tag)}` }}
                            />
                          ) : (
                            <span className="text-slate-500">{t.allgemein.unbekannt}</span>
                          )}
                        </td>
                        <td className={rechts} data-sortwert={z.prozent?.toFixed() ?? ""}>
                          {z.prozent ? mitVorzeichen(z.prozent) : <span className="text-slate-500">{t.allgemein.unbekannt}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Tabelle>
                {jnkm.some((j) => j.vergleich.aktuell?.unvollstaendig || j.vergleich.vorher?.unvollstaendig) && <p className="mt-1 text-xs text-amber-700">{`* ${tj.unvollstaendig}`}</p>}
              </div>
            </>
          )}
        </Karte>
      )}

      {schreiben && (
        <Karte titel={th.neu}>
          <Formular aktion={hausverwaltungSpeichern} absenden={t.allgemein.speichern} className="space-y-3" zuruecksetzen>
            <Felder>
              <Feld name="name" label={th.name} pflicht />
              <Feld name="ansprechpartner" label={th.ansprechpartner} />
              <Feld name="email" label={th.email} typ="email" />
              <Feld name="telefon" label={th.telefon} />
              <Textfeld name="notiz" label={th.notiz} />
            </Felder>
          </Formular>
        </Karte>
      )}
    </div>
  );
}
