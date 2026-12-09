import { fuelle, texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { hausStatus, strengsteGrenzen, verlauf, verlaufStichtage } from "@/lib/auswertung";
import { ladeAuswertung } from "@/lib/daten/auswertung";
import { ladeMarke } from "@/lib/daten/branding";
import { warnungText } from "@/lib/daten/warnungen";
import { lese } from "@/lib/dateispeicher";
import { DESIGN_STANDARD, diagrammFarbenFuer } from "@/lib/farben";
import { formatierer } from "@/lib/format";
import { gruppenKennzahlen, hausKennzahlen, verkehrswertEintragAm, vollstaendig } from "@/lib/kennzahlen";
import { restschuld } from "@/lib/kredit";
import { onePagerPdf, type OnePagerInhalt } from "@/lib/pdf/onepager";
import { istVersicherungshinweis, type Ampel } from "@/lib/warnungen";

/**
 * One-Pager als PDF für ein Haus (`/api/onepager/haus/<id>`) oder eine Gesellschaft
 * (`/api/onepager/gesellschaft/<id>`). Nur für Rollen mit Zugriff auf Gesellschaften; der
 * Datensatz muss sichtbar sein (sonst 404).
 */
export async function GET(_anfrage: Request, { params }: RouteContext<"/api/onepager/[art]/[id]">) {
  const { art, id } = await params;
  if (art !== "haus" && art !== "gesellschaft") return new Response(null, { status: 404 });
  const kontext = await pruefeZugriff("gesellschaften");
  if (art === "haus") await pruefeZugriff("haeuser");
  const t = texte(kontext.mandant.sprache);
  // Diagrammfarben passend zum gewählten Design (feste Werte für das PDF)
  const DIAGRAMM_FARBEN = diagrammFarbenFuer(kontext.design?.art ?? DESIGN_STANDARD);
  const to = t.auswertungen.onepager;
  const f = formatierer(kontext.mandant);
  const stichtag = ansichtStichtag(kontext);
  const a = await ladeAuswertung(kontext, stichtag, art === "haus" ? { hausId: id } : { gesellschaftId: id }, false);
  const gesellschaft = a.gesellschaften[0];
  if (!gesellschaft || (art === "haus" && a.haeuser.length !== 1)) return new Response(null, { status: 404 });

  const istHaus = art === "haus";
  const haus = istHaus ? a.haeuser[0] : null;
  const hausInfo = haus ? a.hausInfo.get(haus.id)! : null;
  const name = hausInfo?.bezeichnung ?? gesellschaft.name;
  const k = haus ? hausKennzahlen(haus, a.kredite, a.referenzwerte, stichtag) : gruppenKennzahlen(a.haeuser, a.kredite, a.referenzwerte, stichtag);
  const unbekannt = to.unbekannt;
  const spanne = (v: { von: string | null; bis: string | null }) => (v.bis ? fuelle(to.stichtagZusatz, { datum: v.von && v.von !== v.bis ? `${f.datum(v.von)} – ${f.datum(v.bis)}` : f.datum(v.bis) }) : undefined);
  const wertEintrag = haus ? verkehrswertEintragAm(haus, stichtag) : null;
  const verkehrswert = vollstaendig(k.luecken.verkehrswert) && k.haeuser > 0 ? k.verkehrswert : null;
  const rest = a.kredite.length === 0 ? k.restschuld : vollstaendig(k.luecken.restschuld) ? k.restschuld : null;

  const foto = haus
    ? await kontext.db.foto.findFirst({ where: { hausId: haus.id }, orderBy: [{ reihenfolge: "asc" }, { erstelltAm: "asc" }], select: { speicherPfad: true, mimeType: true } })
    : await kontext.db.foto.findFirst({ where: { hausId: { in: a.haeuser.map((h) => h.id) } }, orderBy: [{ reihenfolge: "asc" }, { erstelltAm: "asc" }], select: { speicherPfad: true, mimeType: true } });
  const fotoDaten = foto ? await lese(foto.speicherPfad).catch(() => null) : null;

  const punkte = verlauf(a.haeuser, a.kredite, a.referenzwerte, verlaufStichtage(stichtag, 5), istHaus ? "haus" : "gruppe").filter((p) => p.haeuser > 0);
  const grenzen = strengsteGrenzen(a.covenants);

  // Status: beim Haus die Warnungen des Hauses, bei der Gesellschaft alle ihrer Häuser, Kredite und der Liquidität.
  const hausIds = new Set(a.haeuser.map((h) => h.id));
  const kreditIds = new Set(a.kredite.map((x) => x.id));
  const warnungen = haus
    ? hausStatus(haus, a.kredite, a.warnungen).warnungen
    : a.warnungen.filter((w) => (istVersicherungshinweis(w) ? false : w.art === "leerstand" || w.art === "rueckstand" ? hausIds.has(w.hausId) : w.art === "mietauslauf" || w.art === "leverage" || w.art === "einzahlung" ? false : w.art === "liquiditaet" || w.art === "reichweite" ? w.gesellschaftId === gesellschaft.id : kreditIds.has(w.kreditId)));
  const ampel: Ampel = warnungen.some((w) => w.stufe === "hoch") ? "rot" : warnungen.length > 0 ? "gelb" : "gruen";

  const erstellt = f.datum(stichtag);
  const inhalt: OnePagerInhalt = {
    mandant: kontext.mandant.name,
    titel: name,
    untertitel: hausInfo
      ? [[hausInfo.strasse, [hausInfo.plz, hausInfo.ort].filter(Boolean).join(" ")].filter(Boolean).join(", "), fuelle(to.haus, { gesellschaft: gesellschaft.name })].filter(Boolean).join(" · ")
      : fuelle(to.gesellschaft, { haeuser: a.haeuser.length }),
    stand: fuelle(to.stand, { datum: erstellt }),
    foto: fotoDaten && foto ? { daten: new Uint8Array(fotoDaten), mime: foto.mimeType } : null,
    keinFoto: to.keinFoto,
    kennzahlenTitel: to.kennzahlen,
    kennzahlen: [
      { name: to.einheiten, wert: fuelle(to.einheitenWert, { einheiten: k.einheiten, flaeche: f.zahl(k.flaeche, 0) }) },
      { name: to.verkehrswert, wert: verkehrswert ? f.betragGanz(verkehrswert) : unbekannt, zusatz: wertEintrag ? fuelle(to.stichtagZusatz, { datum: f.datum(wertEintrag.stichtag) }) : spanne(k.luecken.verkehrswert) },
      {
        name: to.kaufpreis,
        wert: vollstaendig(k.luecken.kaufpreis) && k.haeuser > 0 ? f.betragGanz(k.kaufpreis) : unbekannt,
        zusatz: haus?.kaufdatum ? fuelle(to.gekauft, { datum: f.datum(haus.kaufdatum) }) : undefined,
      },
      { name: to.restschuld, wert: rest ? f.betragGanz(rest) : unbekannt, zusatz: spanne(k.luecken.restschuld) },
      { name: to.ltv, wert: k.ltv ? f.prozent(k.ltv, 1) : unbekannt },
      { name: to.soll, wert: f.betragGanz(k.sollJahr) },
      { name: to.ist, wert: f.betragGanz(k.istJahr) },
      { name: to.leerstand, wert: k.leerstandQuote ? f.prozent(k.leerstandQuote, 1) : unbekannt },
      { name: to.dscr, wert: k.dscr ? f.zahl(k.dscr, 2) : unbekannt },
    ],
    diagramme: [
      {
        titel: to.diagrammLtv,
        reihen: [{ name: "LTV", farbe: DIAGRAMM_FARBEN[0], punkte: punkte.map((p) => ({ x: p.datum, y: p.ltv })) }],
        format: (w) => f.prozent(w, 0),
        grenze: grenzen.ltv ? { name: to.grenze, wert: grenzen.ltv } : null,
      },
      {
        titel: to.diagrammMiete,
        reihen: [
          { name: t.auswertungen.verlauf.reihen.soll, farbe: DIAGRAMM_FARBEN[1], punkte: punkte.map((p) => ({ x: p.datum, y: p.sollJahr })) },
          { name: t.auswertungen.verlauf.reihen.ist, farbe: DIAGRAMM_FARBEN[2], punkte: punkte.map((p) => ({ x: p.datum, y: p.istJahr })) },
        ],
        format: (w) => f.betragKurz(w),
      },
    ],
    keinDiagramm: t.auswertungen.verlauf.keinDiagramm,
    krediteTitel: to.kredite,
    krediteSpalten: [to.krediteSpalten.kredit, to.krediteSpalten.bank, to.krediteSpalten.restschuld, to.krediteSpalten.zins, to.krediteSpalten.zinsbindung, to.krediteSpalten.laufzeit],
    kredite: a.kredite
      .map((x) => ({ x, rest: restschuld(x, stichtag) }))
      .filter(({ rest: r }) => r === null || r.greaterThan(0))
      .slice(0, 8)
      .map(({ x, rest: r }) => [
        x.bezeichnung,
        a.kreditInfo.get(x.id)?.bank ?? "–",
        r ? f.betragGanz(r) : unbekannt,
        x.zinsArt === "VARIABEL" ? to.variabel : x.sollzins ? f.prozent(x.sollzins, 2) : unbekannt,
        x.zinsArt === "VARIABEL" ? "–" : x.zinsbindungBis ? f.datum(x.zinsbindungBis) : unbekannt,
        x.laufzeitBis ? f.datum(x.laufzeitBis) : unbekannt,
      ]),
    keineKredite: to.keineKredite,
    statusTitel: to.status,
    status: { ampel, text: to.statusText[ampel] },
    warnungen: warnungen.slice(0, 6).map((w) => `${t.uebersicht.arten[w.art]}: ${warnungText(w, t, f, stichtag)}`),
    quelle: fuelle(to.quelle, { datum: erstellt }),
    fusszeile: (seite, seiten) => fuelle(to.fusszeile, { mandant: kontext.mandant.name, name, datum: erstellt, seite, seiten }),
  };
  const pdf = await onePagerPdf(inhalt, await ladeMarke(kontext, true));
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(fuelle(to.dateiname, { name, datum: stichtag }))}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
