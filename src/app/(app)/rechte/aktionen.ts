"use server";

import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { Prisma } from "@/generated/prisma/client";
import { texte } from "@/i18n";
import { ANSICHT_COOKIE, getKontext, pruefeZugriff } from "@/lib/auth/kontext";
import { AUSSCHNITT_BEREICHE, BEREICHE, STUFEN, VORLAGE_RECHTE, VORLAGEN, einzelRechteAus, gruppenRechteAus, startseite, type Bereich, type Stufe } from "@/lib/auth/rechte";
import { DOKUMENT_KATEGORIEN } from "@/lib/dokument-vorschlag";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";
import { FESTE_REITER, NAVIGATION } from "@/lib/navigation";

/** Alle Reiterpfade, die sich ein- und ausschalten lassen. */
const SCHALTBARE_REITER = NAVIGATION.flatMap((g) => g.reiter.map((r) => r.pfad)).filter((p) => !FESTE_REITER.includes(p));
const TYPEN: string[] = DOKUMENT_KATEGORIEN.map((k) => k.name);

const istBereich = (b: string): b is Bereich => (BEREICHE as readonly string[]).includes(b);
const naechsteStufe = (s: Stufe): Stufe => STUFEN[(STUFEN.indexOf(s) + 1) % STUFEN.length];

async function verwaltung() {
  return pruefeZugriff("benutzerverwaltung", "schreiben");
}

/** Neue Gruppe aus einer Vorlage. */
export async function gruppeAnlegen(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  let neueId: string | null = null;
  const ergebnis = await fuehreAus(async () => {
    const kontext = await verwaltung();
    const t = texte(kontext.mandant.sprache).rechte;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const name = f.pflicht("name", t.name);
    const vorlage = f.auswahl("vorlage", t.vorlage, VORLAGEN);
    if (await kontext.db.benutzergruppe.findFirst({ where: { name }, select: { id: true } })) throw new EingabeFehler(t.nameVergeben);
    const v = VORLAGE_RECHTE[vorlage];
    const g = await kontext.db.benutzergruppe.create({
      data: {
        name,
        beschreibung: f.text("beschreibung"),
        vorlage,
        alleDaten: v.alleDaten,
        bereiche: v.bereiche,
        reiterAus: v.reiterAus,
        hausverwaltungsdetails: v.hausverwaltungsdetails,
        dokumenttypen: v.dokumenttypen ?? Prisma.DbNull,
      } as never,
      select: { id: true },
    });
    neueId = g.id;
  });
  if (neueId) redirect(`/rechte/gruppen/${neueId}`);
  return ergebnis;
}

/** Schnellschalter in der Rechte-Tabelle: Bereich einer Gruppe weiterschalten (aus → lesen → bearbeiten). */
export async function gruppeBereichSchalten(fd: FormData) {
  const kontext = await verwaltung();
  const id = String(fd.get("gruppeId") ?? "");
  const bereich = String(fd.get("bereich") ?? "");
  const g = await kontext.db.benutzergruppe.findFirst({ where: { id } });
  if (!g) notFound();
  const r = gruppenRechteAus(g);
  if (bereich === "details") {
    await kontext.db.benutzergruppe.update({ where: { id }, data: { hausverwaltungsdetails: !r.hausverwaltungsdetails } });
  } else if (istBereich(bereich)) {
    const neu = naechsteStufe(r.bereiche[bereich] ?? "aus");
    const bereiche = { ...r.bereiche };
    if (neu === "aus") delete bereiche[bereich];
    else bereiche[bereich] = neu;
    await kontext.db.benutzergruppe.update({ where: { id }, data: { bereiche } });
  }
  refresh();
}

/** Schnellschalter für Benutzer: Einzelrecht weiterschalten (wie Gruppe → aus → lesen → bearbeiten → wie Gruppe). */
export async function benutzerBereichSchalten(fd: FormData) {
  const kontext = await verwaltung();
  const mitgliedschaftId = String(fd.get("mitgliedschaftId") ?? "");
  const bereich = String(fd.get("bereich") ?? "");
  const m = await kontext.db.mitgliedschaft.findFirst({ where: { id: mitgliedschaftId }, select: { id: true, einzelrecht: true } });
  if (!m) notFound();
  const e = einzelRechteAus(m.einzelrecht) ?? {};
  const bereiche = { ...(e.bereiche ?? {}) };
  let details = e.hausverwaltungsdetails ?? null;
  if (bereich === "details") {
    details = details === null ? true : details ? false : null;
  } else if (istBereich(bereich)) {
    const jetzt = bereiche[bereich];
    if (jetzt === undefined) bereiche[bereich] = "aus";
    else if (jetzt === "schreiben") delete bereiche[bereich];
    else bereiche[bereich] = naechsteStufe(jetzt);
  } else return;
  await speichereEinzelrecht(kontext, mitgliedschaftId, { bereiche, hausverwaltungsdetails: details });
  refresh();
}

type Db = Awaited<ReturnType<typeof getKontext>>["db"];

async function speichereEinzelrecht(
  kontext: { db: Db },
  mitgliedschaftId: string,
  aenderung: { bereiche?: Partial<Record<Bereich, Stufe>>; reiter?: Record<string, boolean>; hausverwaltungsdetails?: boolean | null; dokumenttypen?: string[] | null },
) {
  const daten = {
    ...(aenderung.bereiche !== undefined ? { bereiche: aenderung.bereiche } : {}),
    ...(aenderung.reiter !== undefined ? { reiter: aenderung.reiter } : {}),
    ...(aenderung.hausverwaltungsdetails !== undefined ? { hausverwaltungsdetails: aenderung.hausverwaltungsdetails } : {}),
    ...(aenderung.dokumenttypen !== undefined ? { dokumenttypen: aenderung.dokumenttypen ?? Prisma.DbNull } : {}),
  };
  const vorhanden = await kontext.db.einzelrecht.findFirst({ where: { mitgliedschaftId }, select: { id: true } });
  if (vorhanden) await kontext.db.einzelrecht.update({ where: { id: vorhanden.id }, data: daten as never });
  else await kontext.db.einzelrecht.create({ data: { mitgliedschaftId, ...daten } as never });
}

type ZielZeile = { portfolioId: string | null; gesellschaftId: string | null; hausId: string | null; hausverwaltungId: string | null };
const LEER: ZielZeile = { portfolioId: null, gesellschaftId: null, hausId: null, hausverwaltungId: null };

/** Angekreuzte Ziele eines Formulars (Feldnamen mit Präfix, z. B. „portfolio“ oder „a_portfolio“). */
function zieleAus(alle: (name: string) => string[], praefix: string): ZielZeile[] {
  return [
    ...alle(`${praefix}portfolio`).map((x) => ({ ...LEER, portfolioId: x })),
    ...alle(`${praefix}gesellschaft`).map((x) => ({ ...LEER, gesellschaftId: x })),
    ...alle(`${praefix}haus`).map((x) => ({ ...LEER, hausId: x })),
    ...alle(`${praefix}hausverwaltung`).map((x) => ({ ...LEER, hausverwaltungId: x })),
  ].filter((x) => x.portfolioId || x.gesellschaftId || x.hausId || x.hausverwaltungId);
}

/**
 * Gleicht die Freigaben (bereich = null) oder den Ausschnitt eines Bereichs für eine Gruppe oder einen
 * Benutzer mit der gewünschten Liste ab. Sperren eines Benutzers bleiben unberührt.
 */
async function gleicheZieleAb(kontext: { db: Db }, wer: { gruppeId: string } | { mitgliedschaftId: string }, bereich: string | null, gewuenscht: ZielZeile[]) {
  const schluessel = (x: ZielZeile) => `${x.portfolioId}|${x.gesellschaftId}|${x.hausId}|${x.hausverwaltungId}`;
  const bisher = await kontext.db.datenfreigabe.findMany({
    where: { ...wer, bereich, freigabe: true },
    select: { id: true, portfolioId: true, gesellschaftId: true, hausId: true, hausverwaltungId: true },
  });
  const soll = new Set(gewuenscht.map(schluessel));
  const ist = new Set(bisher.map(schluessel));
  const weg = bisher.filter((x) => !soll.has(schluessel(x))).map((x) => x.id);
  if (weg.length > 0) await kontext.db.datenfreigabe.deleteMany({ where: { id: { in: weg } } });
  for (const x of gewuenscht) if (!ist.has(schluessel(x))) await kontext.db.datenfreigabe.create({ data: { ...wer, bereich, freigabe: true, ...x } as never });
}

/**
 * Ausschnitt eines Bereichs für eine Gruppe oder einen Benutzer speichern: „wie Grundeinstellung“
 * (keine Zeilen) oder eingeschränkt auf Portfolios, Gesellschaften, Häuser und Hausverwaltungen.
 */
export async function ausschnittSpeichern(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await verwaltung();
    const t = texte(kontext.mandant.sprache).rechte;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const bereich = f.pflicht("bereich", t.ausschnitt.bereich);
    if (!(AUSSCHNITT_BEREICHE as readonly string[]).includes(bereich)) throw new EingabeFehler(t.ausschnitt.bereich);
    const gruppeId = f.text("gruppeId");
    const mitgliedschaftId = f.text("mitgliedschaftId");
    let wer: { gruppeId: string } | { mitgliedschaftId: string };
    if (gruppeId) {
      if (!(await kontext.db.benutzergruppe.findFirst({ where: { id: gruppeId }, select: { id: true } }))) notFound();
      wer = { gruppeId };
    } else if (mitgliedschaftId) {
      if (!(await kontext.db.mitgliedschaft.findFirst({ where: { id: mitgliedschaftId }, select: { id: true } }))) notFound();
      wer = { mitgliedschaftId };
    } else notFound();
    const eingeschraenkt = f.text("modus") === "eingeschraenkt";
    const ziele = eingeschraenkt ? zieleAus(f.alle, "") : [];
    // Ohne Ziel wäre der Bereich wieder offen; deshalb ausdrücklich mindestens ein Ziel verlangen.
    if (eingeschraenkt && ziele.length === 0) throw new EingabeFehler(t.ausschnitt.zielFehlt);
    await gleicheZieleAb(kontext, wer, bereich, ziele);
    refresh();
    return { ok: t.gespeichert };
  });
}

/** Gruppe vollständig speichern (Detailseite). */
export async function gruppeSpeichern(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await verwaltung();
    const t = texte(kontext.mandant.sprache).rechte;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const id = f.pflicht("id", "id");
    const g = await kontext.db.benutzergruppe.findFirst({ where: { id }, select: { id: true } });
    if (!g) notFound();
    const name = f.pflicht("name", t.name);
    if (await kontext.db.benutzergruppe.findFirst({ where: { name, id: { not: id } }, select: { id: true } })) throw new EingabeFehler(t.nameVergeben);

    const bereiche: Partial<Record<Bereich, "lesen" | "schreiben">> = {};
    for (const b of BEREICHE) {
      const s = f.text(`b_${b}`);
      if (s === "lesen" || s === "schreiben") bereiche[b] = s;
    }
    const sichtbar = new Set(f.alle("reiter"));
    const reiterAus = SCHALTBARE_REITER.filter((p) => !sichtbar.has(p));
    const dokumenttypen = f.text("dokumentModus") === "auswahl" ? f.alle("dokumenttyp").filter((x) => TYPEN.includes(x)) : null;

    await kontext.db.benutzergruppe.update({
      where: { id },
      data: {
        name,
        beschreibung: f.text("beschreibung"),
        bereiche,
        reiterAus,
        hausverwaltungsdetails: fd.get("details") === "an",
        alleDaten: fd.get("alleDaten") === "an",
        dokumenttypen: dokumenttypen ?? Prisma.DbNull,
      },
    });

    // Daten-Umfang (Grundeinstellung): Freigaben der Gruppe abgleichen; Ausschnitte je Bereich bleiben unberührt.
    await gleicheZieleAb(kontext, { gruppeId: id }, null, zieleAus(f.alle, ""));

    // Mitglieder abgleichen
    const mitglieder = new Set(f.alle("mitglied"));
    const vorher = await kontext.db.gruppenmitglied.findMany({ where: { gruppeId: id }, select: { id: true, mitgliedschaftId: true } });
    const raus = vorher.filter((m) => !mitglieder.has(m.mitgliedschaftId)).map((m) => m.id);
    if (raus.length > 0) await kontext.db.gruppenmitglied.deleteMany({ where: { id: { in: raus } } });
    const drin = new Set(vorher.map((m) => m.mitgliedschaftId));
    for (const mitgliedschaftId of mitglieder) if (!drin.has(mitgliedschaftId)) await kontext.db.gruppenmitglied.create({ data: { gruppeId: id, mitgliedschaftId } as never });

    refresh();
    return { ok: t.gespeichert };
  });
}

export async function gruppeLoeschen(id: string): Promise<AktionsErgebnis> {
  let geloescht = false;
  const ergebnis = await fuehreAus(async () => {
    const kontext = await verwaltung();
    const { count } = await kontext.db.benutzergruppe.deleteMany({ where: { id } });
    if (count === 0) notFound();
    geloescht = true;
  });
  if (geloescht) redirect("/rechte");
  return ergebnis;
}

/** Gruppen und Einzelrechte eines Benutzers speichern (Detailseite). */
export async function benutzerSpeichern(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await verwaltung();
    const t = texte(kontext.mandant.sprache).rechte;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const mitgliedschaftId = f.pflicht("mitgliedschaftId", "id");
    const m = await kontext.db.mitgliedschaft.findFirst({ where: { id: mitgliedschaftId }, select: { id: true } });
    if (!m) notFound();

    const gruppen = new Set(f.alle("gruppe"));
    const vorher = await kontext.db.gruppenmitglied.findMany({ where: { mitgliedschaftId }, select: { id: true, gruppeId: true } });
    const raus = vorher.filter((x) => !gruppen.has(x.gruppeId)).map((x) => x.id);
    if (raus.length > 0) await kontext.db.gruppenmitglied.deleteMany({ where: { id: { in: raus } } });
    const drin = new Set(vorher.map((x) => x.gruppeId));
    for (const gruppeId of gruppen) if (!drin.has(gruppeId)) await kontext.db.gruppenmitglied.create({ data: { gruppeId, mitgliedschaftId } as never });

    const bereiche: Partial<Record<Bereich, Stufe>> = {};
    for (const b of BEREICHE) {
      const s = f.text(`b_${b}`);
      if (s && (STUFEN as string[]).includes(s)) bereiche[b] = s as Stufe;
    }
    const reiter: Record<string, boolean> = {};
    for (const p of SCHALTBARE_REITER) {
      const s = f.text(`r_${p}`);
      if (s === "an") reiter[p] = true;
      if (s === "aus") reiter[p] = false;
    }
    const d = f.text("details");
    const dokumenttypen = f.text("dokumentModus") === "auswahl" ? f.alle("dokumenttyp").filter((x) => TYPEN.includes(x)) : null;
    await speichereEinzelrecht(kontext, mitgliedschaftId, { bereiche, reiter, hausverwaltungsdetails: d === "an" ? true : d === "aus" ? false : null, dokumenttypen });
    refresh();
    return { ok: t.gespeichert };
  });
}

/** Freigabe oder Sperre eines Portfolios, einer Gesellschaft oder eines Hauses für einen Benutzer. */
export async function freigabeHinzufuegen(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await verwaltung();
    const t = texte(kontext.mandant.sprache).rechte;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const mitgliedschaftId = f.pflicht("mitgliedschaftId", "id");
    const objekt = f.pflicht("objekt", t.objekt);
    const [art, id] = objekt.split(":");
    const feld = art === "p" ? "portfolioId" : art === "g" ? "gesellschaftId" : art === "h" ? "hausId" : art === "v" ? "hausverwaltungId" : null;
    if (!feld || !id) throw new EingabeFehler(t.objekt);
    await kontext.db.datenfreigabe.create({ data: { mitgliedschaftId, freigabe: fd.get("art") !== "sperre", [feld]: id } as never });
    refresh();
    return { ok: t.gespeichert };
  });
}

export async function freigabeLoeschen(fd: FormData) {
  const kontext = await verwaltung();
  await kontext.db.datenfreigabe.deleteMany({ where: { id: String(fd.get("id") ?? ""), mitgliedschaftId: { not: null }, bereich: null } });
  refresh();
}

/** „Ansicht als …“ starten: Admin sieht die App wie der gewählte Benutzer (nur lesen). */
export async function ansichtStarten(fd: FormData) {
  const kontext = await verwaltung();
  if (kontext.rolle !== "ADMIN") redirect("/rechte");
  const ziel = await kontext.db.mitgliedschaft.findFirst({ where: { id: String(fd.get("mitgliedschaftId") ?? "") }, select: { id: true, rolle: true } });
  if (!ziel || ziel.id === kontext.mitgliedschaftId) redirect("/rechte");
  (await cookies()).set(ANSICHT_COOKIE, `${kontext.mandant.id}|${ziel.id}`, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
  redirect(startseite(ziel.rolle));
}

/** „Ansicht als …“ beenden; braucht keine Rechte (löscht nur die eigene Einstellung). */
export async function ansichtBeenden() {
  (await cookies()).delete(ANSICHT_COOKIE);
  redirect("/rechte");
}
