"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { alsDbDatum, heute, isoDatum } from "@/lib/datum";
import { gleicherOrt, sichtbareOrte } from "@/lib/daten/maerkte";
import { formatierer } from "@/lib/format";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";
import { KiFehler, fuehreMarktrechercheDurch, kiModus } from "@/lib/ki-claude";
import { QUELLEN_SCHLUESSEL } from "@/lib/marktquellen";
import { demoRecherche, pruefeRecherche, type Entscheidung, type GepruefteRecherche, type Vorschlag } from "@/lib/marktrecherche";

async function schreibKontext() {
  const kontext = await pruefeZugriff("haeuser", "schreiben");
  return { kontext, t: texte(kontext.mandant.sprache) };
}

/** KI-Recherche für eine Stadt starten: nur auf Knopfdruck, nur für Städte mit sichtbarem Haus; speichert nur Vorschläge. */
export async function rechercheStarten(ort: string): Promise<AktionsErgebnis> {
  let neu: string | null = null;
  const ergebnis = await fuehreAus(async () => {
    const { kontext, t } = await schreibKontext();
    const tr = t.marktrecherche;
    const stadt = (await sichtbareOrte(kontext)).find((o) => gleicherOrt(o.ort, ort));
    if (!stadt) throw new EingabeFehler(tr.ortFehlt);
    const modus = kiModus();
    if (modus === "aus") throw new EingabeFehler(tr.kiAus);
    const offen = await kontext.db.marktrecherche.findMany({ where: { status: "OFFEN" }, select: { ort: true } });
    if (offen.some((r) => gleicherOrt(r.ort, stadt.ort))) throw new EingabeFehler(tr.schonOffen);
    let geprueft: GepruefteRecherche;
    let modell: string = tr.demoModell;
    try {
      if (modus === "claude") {
        const r = await fuehreMarktrechercheDurch(stadt.ort, stadt.stadtteile, heute(), t);
        geprueft = r.ergebnis;
        modell = r.modell;
      } else geprueft = pruefeRecherche(demoRecherche(stadt.ort), null, heute());
    } catch (e) {
      throw new EingabeFehler(e instanceof KiFehler ? e.message : t.ki.fehlerFormat);
    }
    const ohne = geprueft.vorschlaege.length === 0;
    const r = await kontext.db.marktrecherche.create({
      data: { ort: stadt.ort, status: ohne ? "ERLEDIGT" : "OFFEN", abgeschlossenAm: ohne ? new Date() : null, vorschlaege: geprueft.vorschlaege, verworfen: geprueft.verworfen, hinweise: geprueft.hinweise, modell, gestartetVon: kontext.benutzer.name } as never,
      select: { id: true },
    });
    neu = r.id;
  });
  if (neu) redirect(`/maerkte/recherche/${neu}`);
  return ergebnis;
}

async function offeneRecherche(id: string) {
  const { kontext, t } = await schreibKontext();
  const r = await kontext.db.marktrecherche.findFirst({ where: { id } });
  if (!r || !(await sichtbareOrte(kontext)).some((o) => gleicherOrt(o.ort, r.ort))) throw new EingabeFehler(t.marktrecherche.ortFehlt);
  return { kontext, t, r, vorschlaege: r.vorschlaege as unknown as Vorschlag[] };
}

/** Einen Vorschlag übernehmen (neuer Marktwert im Verlauf, nichts wird überschrieben) oder verwerfen. */
export async function vorschlagEntscheiden(id: string, nr: number, entscheidung: Entscheidung): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, t, r, vorschlaege } = await offeneRecherche(id);
    const tr = t.marktrecherche;
    const f = formatierer(kontext.mandant);
    const v = vorschlaege.find((x) => x.nr === nr);
    if (!v || v.entscheidung || r.status !== "OFFEN") throw new EingabeFehler(tr.nichtMehrOffen);
    if (entscheidung === "uebernommen") {
      const notiz = fuelle(tr.notiz, { datum: f.datum(isoDatum(r.erstelltAm)), modell: r.modell, name: kontext.benutzer.name }) + (v.wertAusSpanne ? tr.notizSpanne : "");
      const m = await kontext.db.marktdatum.create({
        data: { art: v.art, ort: r.ort, stadtteil: v.stadtteil, wert: v.wert, wertVon: v.wertVon, wertBis: v.wertBis, link: v.link, abgerufenAm: alsDbDatum(isoDatum(r.erstelltAm)), stichtag: alsDbDatum(v.stichtag), quelle: v.quelle, notiz, erstelltVon: kontext.benutzer.name } as never,
        select: { id: true },
      });
      v.marktdatumId = m.id;
    }
    v.entscheidung = entscheidung;
    v.entschiedenVon = kontext.benutzer.name;
    v.entschiedenAm = new Date().toISOString();
    const fertig = vorschlaege.every((x) => x.entscheidung);
    await kontext.db.marktrecherche.updateMany({ where: { id, status: "OFFEN" }, data: { vorschlaege: vorschlaege as never, ...(fertig ? { status: "ERLEDIGT", abgeschlossenAm: new Date() } : {}) } });
    refresh();
  });
}

/** Alle noch offenen Vorschläge verwerfen und die Recherche abschließen. */
export async function rechercheAbschliessen(id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, r, vorschlaege } = await offeneRecherche(id);
    if (r.status !== "OFFEN") return;
    const jetzt = new Date();
    for (const v of vorschlaege) if (!v.entscheidung) Object.assign(v, { entscheidung: "verworfen", entschiedenVon: kontext.benutzer.name, entschiedenAm: jetzt.toISOString() });
    await kontext.db.marktrecherche.updateMany({ where: { id, status: "OFFEN" }, data: { vorschlaege: vorschlaege as never, status: "ERLEDIGT", abgeschlossenAm: jetzt } });
    refresh();
  });
}

/** Kosten einer bezahlten Datenquelle laut Angebot eintragen (neuer Eintrag, frühere bleiben als Verlauf). */
export async function angebotEintragen(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, t } = await schreibKontext();
    const tq = t.marktquellen;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const quelle = f.auswahl("quelle", tq.quelle, QUELLEN_SCHLUESSEL);
    const stand = f.datum("stand", tq.stand);
    if (stand > heute()) throw new EingabeFehler(tq.standZukunft);
    await kontext.db.marktquelleAngebot.create({ data: { quelle, kosten: f.pflicht("kosten", tq.kosten).slice(0, 200), stand: alsDbDatum(stand), notiz: f.text("notiz")?.slice(0, 500) ?? null, eingetragenVon: kontext.benutzer.name } as never });
    refresh();
    return { ok: tq.eingetragenOk };
  });
}
