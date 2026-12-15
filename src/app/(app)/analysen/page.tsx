import Link from "next/link";
import { AnalyseAuswahl, type AuswahlArt } from "@/components/analyse-auswahl";
import { Formular } from "@/components/formular";
import { Begriff, Glossar } from "@/components/herleitung";
import { Karte, Leer, Marke, Seitenkopf, Tabelle, type Ton } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { ANALYSE_ARTEN, ANALYSEN, EMPFAENGER, gliederung, kompaktSeiten, mitForm, standardGliederung, standardZeitraum, VERFUEGBARE_ABSCHNITTE, VERGLEICHE, type AnalyseArt } from "@/lib/analyse/arten";
import { heute } from "@/lib/datum";
import { erlaubt } from "@/lib/daten/portfolio";
import { archivFilter } from "@/lib/daten/quartalsbericht";
import { vorlagenFilter } from "@/lib/daten/vorlagen";
import { formatierer } from "@/lib/format";
import { kiModus, KI_MODELL } from "@/lib/ki-claude";
import { analyseErstellen } from "./aktionen";

const STATUS_TON: Record<"ENTWURF" | "FREIGEGEBEN" | "VERWORFEN", Ton> = { ENTWURF: "warnung", FREIGEGEBEN: "gut", VERWORFEN: "neutral" };

/**
 * Fenster „Analysen“ (Prompt 10): Art, Gesellschaft(en), Zeitraum, Vergleich, Empfänger, Abschnitte und
 * Hinweise wählen; Erstellen friert die Zahlen ein und öffnet die Vorschau, die die Texte schreibt.
 */
export default async function AnalysenSeite({ searchParams }: PageProps<"/analysen">) {
  const kontext = await pruefeZugriff("berichte");
  const sicht = await sichtbarkeit(kontext);
  const sp = await searchParams;
  const t = texte(kontext.mandant.sprache);
  const ta = t.analysen;
  const tf = ta.fenster;
  const f = formatierer(kontext.mandant);
  const schreiben = darf(kontext.rechte, "berichte", "schreiben");
  const [liste, gesellschaften, portfolios, vorgaben, vorlagen] = await Promise.all([
    kontext.db.bericht.findMany({
      where: { AND: [{ art: { in: [...ANALYSE_ARTEN] } }, archivFilter(kontext.rolle, sicht.gesellschaftIds)] },
      orderBy: { erstelltAm: "desc" },
      take: 200,
      select: { id: true, art: true, titel: true, stichtag: true, status: true, erstelltVonName: true, erstelltAm: true },
    }),
    schreiben ? kontext.db.gesellschaft.findMany({ where: { id: erlaubt(sicht.gesellschaftIds) }, orderBy: { name: "asc" }, select: { id: true, name: true, portfolioId: true } }) : [],
    schreiben ? kontext.db.portfolio.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
    schreiben ? kontext.db.analysevorgabe.findMany({ select: { art: true, gliederung: true } }) : [],
    schreiben ? kontext.db.berichtsvorlage.findMany({ where: { status: "AKTIV", format: "DOCX", ...vorlagenFilter(sicht) }, orderBy: [{ name: "asc" }, { version: "desc" }], select: { id: true, name: true, version: true } }) : [],
  ]);

  const gemerkt = new Map(vorgaben.map((v) => [v.art, v.gliederung]));
  const pflicht = new Set(["datenluecken", "anhang"]);
  const arten: AuswahlArt[] = ANALYSE_ARTEN.map((art) => {
    const z = standardZeitraum(art, heute());
    // Gemerkte Wahl ohne jeden Fachabschnitt stammt aus der Zeit, als es nur die Rahmenabschnitte gab: dann Standard
    const gespeichert = gemerkt.get(art);
    const wahl = gespeichert && gespeichert.some((id) => ANALYSEN[art].abschnitte.includes(id)) ? gespeichert : undefined;
    // gemerkte (gewählte) Abschnitte zuerst in ihrer Reihenfolge, dann die übrigen in Standardreihenfolge
    const gewaehlt = wahl ? gliederung(art, wahl).filter((id) => !pflicht.has(id)) : standardGliederung(art).filter((id) => !pflicht.has(id));
    const rest = standardGliederung(art).filter((id) => !pflicht.has(id) && !gewaehlt.includes(id));
    return {
      art,
      name: ta.arten[art].name,
      fuer: ta.arten[art].fuer,
      empfaenger: ANALYSEN[art].empfaenger,
      von: z.von,
      bis: z.bis,
      abschnitte: [...gewaehlt, ...rest].map((id) => ({ id, titel: ta.abschnitte[id as keyof typeof ta.abschnitte], verfuegbar: VERFUEGBARE_ABSCHNITTE.has(id), gewaehlt: gewaehlt.includes(id) })),
      kompakt: mitForm(art) ? kompaktSeiten(art).map((id) => ({ id, titel: ta.abschnitte[id], verfuegbar: VERFUEGBARE_ABSCHNITTE.has(id) })) : null,
    };
  });
  const startArt: AnalyseArt = ANALYSE_ARTEN.find((a) => a === sp.art) ?? "JAHRESBERICHT";
  const sichtbar = new Set(gesellschaften.map((g) => g.id));
  const vorausgewaehlt = typeof sp.g === "string" && sichtbar.has(sp.g) ? [sp.g] : [];
  const modus = kiModus();

  return (
    <div className="max-w-6xl space-y-6">
      <Seitenkopf titel={ta.titel} beschreibung={tf.beschreibung} />

      {schreiben && (
        <Karte titel={tf.erstellen}>
          <p className="mb-4 text-sm text-slate-600" data-ki-modus={modus}>
            {modus === "claude" ? fuelle(tf.kiClaude, { modell: KI_MODELL }) : modus === "demo" ? tf.kiDemo : tf.kiAus} <Begriff k="VierAugen" t={t} />
          </p>
          <Formular aktion={analyseErstellen} absenden={tf.erstellen} laeuftText={tf.laeuft}>
            <AnalyseAuswahl
              arten={arten}
              startArt={startArt}
              gesellschaften={gesellschaften.map((g) => ({ id: g.id, name: g.name }))}
              vorausgewaehlt={vorausgewaehlt}
              portfolios={portfolios
                .map((p) => ({ id: p.id, name: p.name, gesellschaftIds: gesellschaften.filter((g) => g.portfolioId === p.id).map((g) => g.id) }))
                .filter((p) => p.gesellschaftIds.length > 0)}
              vergleiche={VERGLEICHE.map((v) => ({ wert: v, text: ta.vergleich[v] }))}
              empfaenger={EMPFAENGER.map((e) => ({ wert: e, text: ta.empfaenger[e] }))}
              vorlagen={vorlagen.map((v) => ({ id: v.id, text: `${v.name} (V${v.version})` }))}
              texte={{
                art: tf.art,
                gesellschaften: tf.gesellschaften,
                gesellschaftenHinweis: tf.gesellschaftenHinweis,
                portfolio: tf.portfolio,
                portfolioOhne: tf.portfolioOhne,
                zeitraumVon: tf.zeitraumVon,
                zeitraumBis: tf.zeitraumBis,
                zeitraumHinweis: tf.zeitraumHinweis,
                vergleich: tf.vergleich,
                empfaenger: tf.empfaenger,
                empfaengerHinweis: tf.empfaengerHinweis,
                abschnitte: tf.abschnitte,
                abschnitteHinweis: tf.abschnitteHinweis,
                folgt: tf.folgt,
                hoch: tf.hoch,
                runter: tf.runter,
                ziehen: tf.ziehen,
                pflicht: tf.pflicht,
                hinweise: tf.hinweise,
                hinweiseHinweis: tf.hinweiseHinweis,
                mieternamen: tf.mieternamen,
                mieternamenHinweis: tf.mieternamenHinweis,
                wordVorlage: tf.wordVorlage,
                wordVorlageOhne: tf.wordVorlageOhne,
                wordVorlageHinweis: tf.wordVorlageHinweis,
                form: ta.kompakt.form,
                formHinweis: ta.kompakt.formHinweis,
                formen: ta.kompakt.formen,
                seiten: ta.kompakt.seiten,
                seitenHinweis: ta.kompakt.seitenHinweis,
                seitePflicht: ta.kompakt.seitePflicht,
                herleitung: ta.kompakt.herleitung,
                herleitungHinweis: ta.kompakt.herleitungHinweis,
              }}
            />
          </Formular>
        </Karte>
      )}

      <Karte titel={tf.liste} aktionen={<Link href="/berichte" className="text-sm text-teal-700 hover:underline">{tf.alleBerichte}</Link>}>
        {liste.length === 0 ? (
          <Leer>{tf.keine}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{t.berichtswesen.spalten.titel}</th>
                <th>{t.berichtswesen.spalten.art}</th>
                <th>{t.berichtswesen.spalten.stichtag}</th>
                <th>{t.berichtswesen.spalten.status}</th>
                <th>{t.berichtswesen.spalten.erstellt}</th>
              </tr>
            </thead>
            <tbody>
              {liste.map((b) => (
                <tr key={b.id} data-analyse={b.status}>
                  <td>
                    <Link href={`/berichte/archiv/${b.id}`} className="font-medium hover:underline">
                      {b.titel}
                    </Link>
                  </td>
                  <td>{t.berichtswesen.arten[b.art]}</td>
                  <td data-sortwert={b.stichtag.toISOString().slice(0, 10)}>{f.datum(b.stichtag)}</td>
                  <td>
                    <Marke ton={STATUS_TON[b.status]}>{t.quartalsbericht.stati[b.status]}</Marke>
                  </td>
                  <td className="text-sm" data-sortwert={b.erstelltAm.toISOString()}>{fuelle(t.berichtswesen.erstelltVon, { name: b.erstelltVonName, datum: f.datumZeit(b.erstelltAm) })}</td>
                </tr>
              ))}
            </tbody>
          </Tabelle>
        )}
      </Karte>

      <Glossar begriffe={["VierAugen", "JNKM", "LTV", "DSCR", "NOI"]} t={t} />
    </div>
  );
}
