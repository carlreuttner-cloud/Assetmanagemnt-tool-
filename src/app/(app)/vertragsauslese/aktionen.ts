"use server";

import { notFound, redirect } from "next/navigation";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { fuehreImportDurch } from "@/lib/daten/importvorgang";
import { alsDbDatum, type IsoDatum } from "@/lib/datum";
import { AUSLESE_BEREICH, bezugFeld, darfAuslesen, dokumentBezug, ladeAuslese, ladeVertrag, type Vertragsziel } from "@/lib/daten/vertragsauslese";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";
import { KI_MODELL, KiFehler, fuehreVertragsausleseDurch, kiModus } from "@/lib/ki-claude";
import { demoAuslese, feldDefinition, pruefeAuslese, spaltenWert, type VertragsArt } from "@/lib/vertragsauslese";

const ARTEN: readonly VertragsArt[] = ["MIETVERTRAG", "KREDITVERTRAG", "GUTACHTEN", "VERSICHERUNG"];

/**
 * Liest ein Vertragsdokument aus (nur auf Knopfdruck) und speichert das geprüfte Ergebnis,
 * auch im Fehlerfall. Übernommen wird hier nichts.
 */
export async function vertragAuslesen(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  let ziel: string | null = null;
  const ergebnis = await fuehreAus(async () => {
    const lies = formularLeser(fd);
    const art = lies.auswahl("art", "art", ARTEN);
    const kontext = await pruefeZugriff(AUSLESE_BEREICH[art], "schreiben");
    const t = texte(kontext.mandant.sprache);
    const tv = t.vertragsauslese;
    if (!darfAuslesen(kontext, art)) notFound();
    const modus = kiModus();
    if (modus === "aus") throw new EingabeFehler(tv.nichtKonfiguriert);

    const vertrag: Vertragsziel = { art, id: lies.pflicht("zielId", tv.feld) };
    if (!(await ladeVertrag(kontext, vertrag))) notFound();
    const bezug = bezugFeld(vertrag);
    const dokBezug = await dokumentBezug(kontext, vertrag);
    if (!dokBezug) notFound();
    const dokument = await kontext.db.dokument.findFirst({ where: { id: lies.pflicht("dokumentId", tv.dokument), ...dokBezug }, select: { id: true } });
    if (!dokument) notFound();
    const seitenZeilen = await kontext.db.dokumentSeite.findMany({ where: { dokumentId: dokument.id }, orderBy: { nummer: "asc" }, select: { nummer: true, text: true } });
    if (seitenZeilen.length === 0) throw new EingabeFehler(tv.keinDokument);
    const seiten: string[] = [];
    for (const s of seitenZeilen) seiten[s.nummer - 1] = s.text;
    for (let i = 0; i < seiten.length; i++) seiten[i] ??= "";

    const basis = { dokumentId: dokument.id, art, ...bezug, benutzerId: kontext.benutzer.id };
    const speichern = async (daten: Record<string, unknown>) => {
      const x = await kontext.db.vertragsauslese.create({ data: { ...basis, ...daten } as never, select: { id: true } });
      ziel = `/vertragsauslese/${x.id}`;
    };
    if (modus === "demo") {
      await speichern({ modell: tv.demoModell, status: "ERFOLGREICH", ergebnis: pruefeAuslese(demoAuslese(art, seiten), art, seiten, false) });
      return;
    }
    try {
      const antwort = await fuehreVertragsausleseDurch(art, seiten, t);
      await speichern({ modell: antwort.modell, status: "ERFOLGREICH", ergebnis: antwort.ergebnis, tokensEingabe: antwort.tokensEingabe, tokensAusgabe: antwort.tokensAusgabe });
    } catch (e) {
      if (!(e instanceof KiFehler)) console.error(e);
      await speichern({ modell: KI_MODELL, status: "FEHLER", fehler: e instanceof KiFehler ? e.message : fuelle(t.ki.fehlerVerbindung, { status: "–" }) });
    }
  });
  if (ergebnis.fehler || !ziel) return ergebnis;
  redirect(ziel);
}

/**
 * Übernimmt die ausgewählten, geprüften Vorschläge. Werte kommen nie aus dem Formular, sondern
 * aus dem gespeicherten, geprüften Ergebnis; das Formular wählt nur aus.
 */
export async function angabenUebernehmen(id: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const vorab = await pruefeZugriff("kiAssistent", "schreiben");
    const daten = await ladeAuslese(vorab, id);
    if (!daten || !daten.auslese.ergebnis) notFound();
    const { art } = daten.ziel;
    const kontext = await pruefeZugriff(AUSLESE_BEREICH[art], "schreiben");
    if (!darfAuslesen(kontext, art)) notFound();
    const t = texte(kontext.mandant.sprache);
    const tv = t.vertragsauslese;
    const lies = formularLeser(fd);
    const felder = new Set(lies.alle("feld"));
    const covenantNummern = new Set(lies.alle("covenant").map(Number));
    const vorschlaege = daten.auslese.ergebnis.vorschlaege.filter((v) => felder.has(v.feld));
    const covenants = daten.auslese.ergebnis.covenants.filter((_, i) => covenantNummern.has(i));
    if (vorschlaege.length + covenants.length === 0) throw new EingabeFehler(tv.nichtsAusgewaehlt);

    // Ein Vorgang, alles oder nichts; steht mit allen Einzeländerungen im Importprotokoll und lässt sich rückgängig machen.
    await fuehreImportDurch(
      kontext,
      {
        art: "VERTRAG",
        dateiname: daten.dokument.titel,
        kreditId: art === "KREDITVERTRAG" ? daten.ziel.id : null,
        hausId: daten.vertrag.hausId ?? null,
        original: { dokumentId: daten.dokument.id },
      },
      t,
      async (db, h) => {
        let neueCovenants = 0;
      const bezug = bezugFeld(daten.ziel);
      const spalten: Record<string, unknown> = {};
      for (const v of vorschlaege) {
        const def = feldDefinition(art, v.feld);
        if (!def) continue;
        if (def.spalte) {
          const w = spaltenWert(def.typ, v.wert);
          spalten[def.spalte] = def.typ === "datum" ? alsDbDatum(w as IsoDatum) : def.typ === "text" ? w : def.ganzzahl ? Number(String(w)) : String(w);
        }
        h.fundstelle(fuelle(t.importprotokoll.fundstelleSeite, { seite: v.seite }));
        const angabe = { feld: v.feld, wert: v.wert, dokumentId: daten.dokument.id, seite: v.seite, zitat: v.zitat, ausleseId: id, bestaetigtVonId: kontext.benutzer.id, bestaetigtAm: new Date() };
        const vorhanden = await db.vertragsangabe.findFirst({ where: { ...bezug, feld: v.feld }, select: { id: true } });
        if (vorhanden) await db.vertragsangabe.update({ where: { id: vorhanden.id }, data: angabe });
        else await db.vertragsangabe.create({ data: { ...bezug, ...angabe } as never });
      }
      h.fundstelle(null);
      if (Object.keys(spalten).length > 0) {
        if (art === "MIETVERTRAG") await db.mietverhaeltnis.update({ where: { id: daten.ziel.id }, data: spalten });
        else if (art === "KREDITVERTRAG") await db.kredit.update({ where: { id: daten.ziel.id }, data: spalten });
        // Police bzw. Nachtrag: Werte gelten danach „laut Police“ (Quelle je Feld in der Vertragsangabe)
        else if (art === "VERSICHERUNG") await db.versicherung.update({ where: { id: daten.ziel.id }, data: spalten });
        // Gutachten: Werte gelten danach als „laut Gutachten“ (Quelle in der Vertragsangabe); der Gebäudewert
        // ersetzt damit die Ableitung Verkehrswert − Bodenwert.
        else await db.gutachten.update({ where: { id: daten.ziel.id }, data: spalten });
      }
      for (const c of covenants) {
        const gleich = daten.covenants.some((x) => x.kennzahl === c.kennzahl && x.vergleich === c.vergleich && x.schwellenwert === c.schwellenwert);
        if (gleich) continue;
        h.fundstelle(fuelle(t.importprotokoll.fundstelleSeite, { seite: c.seite }));
        neueCovenants++;
        await db.covenant.create({
          data: {
            kreditId: daten.ziel.id,
            kennzahl: c.kennzahl,
            vergleich: c.vergleich,
            schwellenwert: c.schwellenwert,
            beschreibung: fuelle(tv.covenantBeschreibung, { titel: daten.dokument.titel, seite: c.seite, zitat: c.zitat }).slice(0, 1000),
          } as never,
        });
      }
        return { zahlen: { werte: vorschlaege.length + neueCovenants } };
      },
    );
    return { ok: fuelle(tv.erfolg, { anzahl: vorschlaege.length + covenants.length }) };
  });
}

export async function ausleseLoeschen(id: string): Promise<AktionsErgebnis> {
  let zurueck: string | null = null;
  const ergebnis = await fuehreAus(async () => {
    const kontext = await pruefeZugriff("kiAssistent", "schreiben");
    const daten = await ladeAuslese(kontext, id);
    if (!daten || !darfAuslesen(kontext, daten.ziel.art)) notFound();
    zurueck = daten.vertrag.href;
    // Bestätigte Angaben bleiben erhalten (Quelle: Dokument, Seite, Zitat).
    await kontext.db.vertragsauslese.delete({ where: { id } });
  });
  if (ergebnis.fehler || !zurueck) return ergebnis;
  redirect(zurueck);
}
