"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff, type Kontext } from "@/lib/auth/kontext";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { ladeDatenraum } from "@/lib/daten/datenraum";
import { ladeRaumDokumente, protokolliere, raumFilter } from "@/lib/daten/transaktionsraum";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";
import { fuehreDatenraumAntwortDurch, KiFehler, kiModus } from "@/lib/ki-claude";
import { MAX_ANTWORT, MAX_GUELTIG_TAGE, demoRaumAntwort, leseFundstellen, pruefeRaumAntwort, type GepruefteRaumAntwort } from "@/lib/transaktionsraum";
import { neuerSchluessel } from "@/lib/upload-link";

const ARTEN = ["VERKAUF", "FINANZIERUNG", "SONSTIGES"] as const;

async function schreibKontext() {
  const kontext = await pruefeZugriff("dokumente", "schreiben");
  return { kontext, sicht: await sichtbarkeit(kontext), db: kontext.db, t: texte(kontext.mandant.sprache) };
}

type SchreibKontext = Awaited<ReturnType<typeof schreibKontext>>;

/** Raum im sichtbaren Ausschnitt laden, sonst Fehler. */
async function raumPruefen(id: string) {
  const k = await schreibKontext();
  const raum = await k.db.transaktionsraum.findFirst({ where: { AND: [{ id }, raumFilter(k.sicht)] }, select: { id: true, gesellschaftId: true, hausId: true, widerrufenAm: true } });
  if (!raum) throw new EingabeFehler(k.t.transaktionen.raumFehlt);
  return { ...k, raum };
}

/** Öffentliche Adresse aus APP_URL (Produktion), sonst aus der Anfrage (lokal). */
async function basisUrl() {
  const basis = process.env.APP_URL?.replace(/\/+$/, "");
  if (basis) return basis;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  return `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}`;
}

/** Dokumente, die im Raum freigegeben werden dürfen: bestätigt, im Bezug und für den Benutzer sichtbar. */
async function kandidaten(kontext: Kontext, t: SchreibKontext["t"], raum: { gesellschaftId: string | null; hausId: string | null }) {
  const art = raum.gesellschaftId ? "gesellschaft" : "haus";
  const id = raum.gesellschaftId ?? raum.hausId;
  if (!id) return new Set<string>();
  const d = await ladeDatenraum(kontext, art, id, t.datenraum.ordner, { unbestaetigt: false });
  return new Set(d?.eintraege.map((e) => e.dokument.id) ?? []);
}

export async function raumAnlegen(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, sicht, db, t } = await schreibKontext();
    const tt = t.transaktionen;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const name = f.pflicht("name", tt.name).slice(0, 200);
    const art = f.auswahl("art", tt.art, ARTEN);
    const gegenpartei = f.pflicht("gegenpartei", tt.gegenpartei).slice(0, 200);
    const bezug = f.pflicht("bezug", tt.bezug);
    const [typ, bezugId] = bezug.split(":");
    let gesellschaftId: string | null = null;
    let hausId: string | null = null;
    if (typ === "g" && (sicht.gesellschaftIds === "alle" || sicht.gesellschaftIds.includes(bezugId)) && (await db.gesellschaft.count({ where: { id: bezugId } }))) gesellschaftId = bezugId;
    else if (typ === "h" && (sicht.hausIds === "alle" || sicht.hausIds.includes(bezugId)) && (await db.haus.count({ where: { id: bezugId } }))) hausId = bezugId;
    else throw new EingabeFehler(tt.bezugFehlt);
    const tageText = f.text("tage") ?? "90";
    const tage = Number(tageText);
    if (!/^\d{1,3}$/.test(tageText) || tage < 1 || tage > MAX_GUELTIG_TAGE) throw new EingabeFehler(fuelle(tt.tageFehler, { max: MAX_GUELTIG_TAGE }));
    const gueltigBis = new Date();
    gueltigBis.setDate(gueltigBis.getDate() + tage);
    gueltigBis.setHours(23, 59, 59, 0);
    const s = neuerSchluessel();
    const raum = await db.transaktionsraum.create({
      data: { name, art, gegenpartei, gesellschaftId, hausId, gueltigBis, fragenErlaubt: fd.get("fragenErlaubt") === "on", schluesselHash: s.hash, schluesselEnde: s.ende, erstelltVon: kontext.benutzer.name } as never,
      select: { id: true },
    });
    await protokolliere(db, raum.id, "ANGELEGT", kontext.benutzer.name, { detail: `${gegenpartei}, gültig bis ${gueltigBis.toISOString().slice(0, 10)}` });
    refresh();
    return { ok: fuelle(tt.angelegt, { url: `${await basisUrl()}/transaktion/${s.schluessel}` }) };
  });
}

export async function raumSchluesselErneuern(id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t } = await raumPruefen(id);
    const s = neuerSchluessel();
    await db.transaktionsraum.update({ where: { id }, data: { schluesselHash: s.hash, schluesselEnde: s.ende, widerrufenAm: null } });
    await protokolliere(db, id, "SCHLUESSEL_ERNEUERT", kontext.benutzer.name);
    refresh();
    return { ok: fuelle(t.transaktionen.neuerLink, { url: `${await basisUrl()}/transaktion/${s.schluessel}` }) };
  });
}

export async function raumWiderrufen(id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, raum } = await raumPruefen(id);
    if (!raum.widerrufenAm) {
      await db.transaktionsraum.update({ where: { id }, data: { widerrufenAm: new Date() } });
      await protokolliere(db, id, "WIDERRUFEN", kontext.benutzer.name);
    }
    refresh();
  });
}

export async function raumSpeichern(id: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t } = await raumPruefen(id);
    const tt = t.transaktionen;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const gueltigBis = f.datum("gueltigBis", tt.gueltigBis);
    const bis = new Date(`${gueltigBis}T23:59:59`);
    const max = new Date();
    max.setDate(max.getDate() + MAX_GUELTIG_TAGE);
    if (bis.getTime() > max.getTime()) throw new EingabeFehler(fuelle(tt.tageFehler, { max: MAX_GUELTIG_TAGE }));
    const fragenErlaubt = fd.get("fragenErlaubt") === "on";
    await db.transaktionsraum.update({ where: { id }, data: { gueltigBis: bis, fragenErlaubt } });
    await protokolliere(db, id, "GEAENDERT", kontext.benutzer.name, { detail: `gültig bis ${gueltigBis}, Fragen ${fragenErlaubt ? "erlaubt" : "gesperrt"}` });
    refresh();
    return { ok: t.allgemein.gespeichert };
  });
}

export async function dokumentFreigeben(raumId: string, dokumentId: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t, raum } = await raumPruefen(raumId);
    if (!(await kandidaten(kontext, t, raum)).has(dokumentId)) throw new EingabeFehler(t.transaktionen.dokumentNichtErlaubt);
    const vorhanden = await db.transaktionsraumDokument.findFirst({ where: { raumId, dokumentId }, select: { id: true } });
    if (!vorhanden) {
      await db.transaktionsraumDokument.create({ data: { raumId, dokumentId, freigegebenVon: kontext.benutzer.name } as never });
      await protokolliere(db, raumId, "DOKUMENT_FREIGEGEBEN", kontext.benutzer.name, { dokumentId });
    }
    refresh();
  });
}

export async function alleFreigeben(raumId: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t, raum } = await raumPruefen(raumId);
    const erlaubt = await kandidaten(kontext, t, raum);
    const schon = new Set((await db.transaktionsraumDokument.findMany({ where: { raumId }, select: { dokumentId: true } })).map((d) => d.dokumentId));
    const neu = [...erlaubt].filter((id) => !schon.has(id));
    for (const dokumentId of neu) {
      await db.transaktionsraumDokument.create({ data: { raumId, dokumentId, freigegebenVon: kontext.benutzer.name } as never });
      await protokolliere(db, raumId, "DOKUMENT_FREIGEGEBEN", kontext.benutzer.name, { dokumentId });
    }
    refresh();
    return { ok: fuelle(t.transaktionen.alleFreigegeben, { anzahl: neu.length }) };
  });
}

export async function dokumentEntziehen(raumId: string, dokumentId: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db } = await raumPruefen(raumId);
    const r = await db.transaktionsraumDokument.deleteMany({ where: { raumId, dokumentId } });
    if (r.count) await protokolliere(db, raumId, "DOKUMENT_ENTZOGEN", kontext.benutzer.name, { dokumentId });
    refresh();
  });
}

async function frageLaden(frageId: string) {
  const k = await schreibKontext();
  const frage = await k.db.transaktionsfrage.findFirst({ where: { id: frageId, raum: raumFilter(k.sicht) }, select: { id: true, raumId: true, frage: true, status: true, kiEntwurf: true } });
  if (!frage) throw new EingabeFehler(k.t.transaktionen.frageFehlt);
  return { ...k, frage };
}

/** KI-Entwurf auf Knopfdruck: nur aus den freigegebenen Dokumenten, jede Fundstelle wird geprüft. */
export async function kiEntwurfErstellen(frageId: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t, frage } = await frageLaden(frageId);
    const tt = t.transaktionen;
    if (frage.status === "BEANTWORTET" || frage.status === "ABGELEHNT") throw new EingabeFehler(tt.schonBeantwortet);
    const modus = kiModus();
    if (modus === "aus") throw new EingabeFehler(tt.kiAus);
    const dokumente = (await ladeRaumDokumente(db, frage.raumId)).filter((d) => d.seiten.length > 0);
    if (dokumente.length === 0) throw new EingabeFehler(tt.keineTexte);
    let ergebnis: GepruefteRaumAntwort;
    let modell = "Beispiel (ohne KI)";
    try {
      if (modus === "claude") {
        const r = await fuehreDatenraumAntwortDurch(frage.frage, dokumente, t);
        ergebnis = r.ergebnis;
        modell = r.modell;
      } else ergebnis = pruefeRaumAntwort(demoRaumAntwort(frage.frage, dokumente), dokumente, false);
    } catch (e) {
      const meldung = e instanceof KiFehler ? e.message : t.ki.fehlerFormat;
      await db.transaktionsfrage.update({ where: { id: frageId }, data: { kiFehler: meldung } });
      throw new EingabeFehler(meldung);
    }
    await db.transaktionsfrage.update({ where: { id: frageId }, data: { kiEntwurf: ergebnis as never, kiModell: modell, kiFehler: null, status: "ENTWURF" } });
    await protokolliere(db, frage.raumId, "KI_ENTWURF", kontext.benutzer.name, { frageId, detail: `${modell}, ${ergebnis.fundstellen.length} Fundstellen` });
    refresh();
  });
}

/** Antwort freigeben: Text vom Mitarbeiter (vorbelegt mit dem Entwurf), Fundstellen nur aus dem geprüften Entwurf. */
export async function antwortFreigeben(frageId: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t, frage } = await frageLaden(frageId);
    const tt = t.transaktionen;
    if (frage.status === "BEANTWORTET" || frage.status === "ABGELEHNT") throw new EingabeFehler(tt.schonBeantwortet);
    const f = formularLeser(fd, kontext.mandant.sprache);
    const antwort = f.pflicht("antwort", tt.antwort).slice(0, MAX_ANTWORT);
    const entwurf = frage.kiEntwurf && typeof frage.kiEntwurf === "object" ? leseFundstellen((frage.kiEntwurf as { fundstellen?: unknown }).fundstellen) : [];
    const gewaehlt = new Set(fd.getAll("fundstelle").map(String));
    const fundstellen = entwurf.filter((_, i) => gewaehlt.has(String(i)));
    // Freigegeben bleibt nur, was im Raum noch freigegeben ist.
    const frei = new Set((await db.transaktionsraumDokument.findMany({ where: { raumId: frage.raumId }, select: { dokumentId: true } })).map((d) => d.dokumentId));
    const gueltig = fundstellen.filter((x) => frei.has(x.dokumentId));
    await db.transaktionsfrage.update({
      where: { id: frageId },
      data: { antwort, fundstellen: gueltig as never, status: "BEANTWORTET", beantwortetVon: kontext.benutzer.name, beantwortetAm: new Date() },
    });
    await protokolliere(db, frage.raumId, "ANTWORT_FREIGEGEBEN", kontext.benutzer.name, { frageId, detail: `${gueltig.length} Fundstellen` });
    refresh();
    return { ok: tt.antwortFreigegeben };
  });
}

export async function frageAblehnen(frageId: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t, frage } = await frageLaden(frageId);
    const tt = t.transaktionen;
    if (frage.status === "BEANTWORTET" || frage.status === "ABGELEHNT") throw new EingabeFehler(tt.schonBeantwortet);
    const f = formularLeser(fd, kontext.mandant.sprache);
    const begruendung = f.pflicht("begruendung", tt.begruendung).slice(0, MAX_ANTWORT);
    await db.transaktionsfrage.update({ where: { id: frageId }, data: { antwort: begruendung, fundstellen: [] as never, status: "ABGELEHNT", beantwortetVon: kontext.benutzer.name, beantwortetAm: new Date() } });
    await protokolliere(db, frage.raumId, "FRAGE_ABGELEHNT", kontext.benutzer.name, { frageId });
    refresh();
  });
}
