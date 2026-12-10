"use server";

import { refresh } from "next/cache";
import { fuelle, texte } from "@/i18n";
import { pruefeSichtbar } from "@/lib/auth/datensatz";
import { pruefeZugriff, type Kontext } from "@/lib/auth/kontext";
import { imAusschnitt } from "@/lib/auth/sichtbarkeit";
import { alsDbDatum } from "@/lib/datum";
import { ladeNotizAuswahl } from "@/lib/daten/notizen";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";
import { NOTIZ_ARTEN, NOTIZ_BEREICH, aufgabenTitel, istIntern, istNotizZahl, notizBezug, type NotizArt } from "@/lib/notizen";

const MAX_TEXT = 4000;

/** Notizen schreiben nur interne Benutzer (Admin, Mitarbeiter) mit Recht auf den Bereich des Objekts. */
async function schreibKontext(art: NotizArt) {
  const kontext = await pruefeZugriff(NOTIZ_BEREICH[art]);
  const t = texte(kontext.mandant.sprache);
  if (!istIntern(kontext.rolle) || kontext.rechte.nurLesen) throw new EingabeFehler(t.notizen.nurIntern);
  return { kontext, db: kontext.db, t };
}

/** Prüft das Objekt (Daten-Umfang) und liefert die Bezugsfelder der Notiz. */
async function bezugFuer(kontext: Kontext, art: NotizArt, id: string, fehlt: string) {
  const leer = { gesellschaftId: null as string | null, hausId: null as string | null, kreditId: null as string | null, mieterId: null as string | null, einheitId: null as string | null, dokumentId: null as string | null };
  if (art === "gesellschaft") {
    await pruefeSichtbar(kontext, "gesellschaft", id);
    const g = await kontext.db.gesellschaft.findFirst({ where: { id }, select: { id: true } });
    if (!g) throw new EingabeFehler(fehlt);
    return { ...leer, gesellschaftId: id };
  }
  if (art === "haus") {
    await pruefeSichtbar(kontext, "haus", id);
    const h = await kontext.db.haus.findFirst({ where: { id }, select: { gesellschaftId: true } });
    if (!h) throw new EingabeFehler(fehlt);
    return { ...leer, hausId: id, gesellschaftId: h.gesellschaftId };
  }
  if (art === "kredit") {
    await pruefeSichtbar(kontext, "kredit", id);
    const k = await kontext.db.kredit.findFirst({ where: { id }, select: { gesellschaftId: true } });
    if (!k) throw new EingabeFehler(fehlt);
    return { ...leer, kreditId: id, gesellschaftId: k.gesellschaftId };
  }
  if (art === "einheit") {
    await pruefeSichtbar(kontext, "einheit", id);
    const e = await kontext.db.einheit.findFirst({ where: { id }, select: { hausId: true, haus: { select: { gesellschaftId: true } } } });
    if (!e) throw new EingabeFehler(fehlt);
    return { ...leer, einheitId: id, hausId: e.hausId, gesellschaftId: e.haus.gesellschaftId };
  }
  if (art === "mieter") {
    await pruefeSichtbar(kontext, "mieter", id);
    const m = await kontext.db.mieter.findFirst({
      where: { id },
      select: { mietverhaeltnisse: { orderBy: { beginn: "desc" }, take: 1, select: { einheit: { select: { hausId: true, haus: { select: { gesellschaftId: true } } } } } } },
    });
    if (!m) throw new EingabeFehler(fehlt);
    const e = m.mietverhaeltnisse[0]?.einheit;
    return { ...leer, mieterId: id, hausId: e?.hausId ?? null, gesellschaftId: e?.haus.gesellschaftId ?? null };
  }
  // Dokumente: `kontext.db` liefert nur Dokumente, die der Benutzer sehen darf.
  const d = await kontext.db.dokument.findFirst({ where: { id }, select: { gesellschaftId: true, hausId: true, kreditId: true, haus: { select: { gesellschaftId: true } }, kredit: { select: { gesellschaftId: true } } } });
  if (!d || !imAusschnitt(kontext, "dokumente", { hausId: d.hausId, gesellschaftId: d.gesellschaftId })) throw new EingabeFehler(fehlt);
  return { ...leer, dokumentId: id, hausId: d.hausId, kreditId: d.kreditId, gesellschaftId: d.gesellschaftId ?? d.haus?.gesellschaftId ?? d.kredit?.gesellschaftId ?? null };
}

export async function notizAnlegen(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const f0 = formularLeser(fd, "de");
    const art = f0.auswahl("art", "Art", NOTIZ_ARTEN);
    const { kontext, db, t } = await schreibKontext(art);
    const tn = t.notizen;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const text = f.pflicht("text", tn.text).trim();
    if (text.length > MAX_TEXT) throw new EingabeFehler(fuelle(tn.zuLang, { max: MAX_TEXT }));
    const bezug = await bezugFuer(kontext, art, f.pflicht("objektId", tn.objekt), tn.objektFehlt);
    const zahl = f.text("zahl");
    if (zahl && !istNotizZahl(zahl)) throw new EingabeFehler(tn.zahlUngueltig);
    const faellig = f.datumOptional("faelligAm", tn.faelligAm);
    const auswahl = await ladeNotizAuswahl(kontext);
    const erwaehntId = f.text("erwaehntId");
    if (erwaehntId && !auswahl?.personen.some((p) => p.id === erwaehntId)) throw new EingabeFehler(tn.personUngueltig);
    const gruppenIds = [...new Set(fd.getAll("gruppe").map(String).filter(Boolean))];
    if (gruppenIds.some((g) => !auswahl?.gruppen.some((x) => x.id === g))) throw new EingabeFehler(tn.gruppeUngueltig);
    const fuerGruppen = f.text("sichtbarkeit") === "GRUPPEN";
    if (fuerGruppen && gruppenIds.length === 0) throw new EingabeFehler(tn.gruppeFehlt);
    const alsAufgabe = fd.get("alsAufgabe") === "on";
    // Nur an Gesellschaft, Haus oder Kredit: Analysen lesen Notizen je Gesellschaft
    const fuerBerichte = fd.get("fuerBerichte") === "on" && (art === "gesellschaft" || art === "haus" || art === "kredit");

    const notiz = await db.notiz.create({
      data: {
        text,
        zahl: zahl || null,
        ...bezug,
        faelligAm: faellig ? alsDbDatum(faellig) : null,
        sichtbarkeit: fuerGruppen ? "GRUPPEN" : "INTERN",
        fuerBerichte,
        erwaehntId: erwaehntId || null,
        erstelltVonId: kontext.benutzer.id,
        erstelltVonName: kontext.benutzer.name,
      } as never,
      select: { id: true },
    });
    if (fuerGruppen) await db.notizGruppe.createMany({ data: gruppenIds.map((gruppeId) => ({ notizId: notiz.id, gruppeId })) as never });
    if (alsAufgabe) {
      // Aufgabe für die erwähnte Person, sonst für den Verfasser; die Fälligkeit wandert mit.
      const aufgabe = await db.aufgabe.create({
        data: {
          titel: aufgabenTitel(text),
          beschreibung: text.length > 120 || text.includes("\n") ? text.slice(0, 2000) : null,
          faelligAm: faellig ? alsDbDatum(faellig) : null,
          zustaendigId: erwaehntId || kontext.benutzer.id,
          quelle: "MANUELL",
          href: `/notizen?n=${notiz.id}`,
          grundlage: tn.aufgabeGrundlage,
          gesellschaftId: bezug.gesellschaftId,
          hausId: bezug.hausId,
          erstelltVon: kontext.benutzer.name,
        } as never,
        select: { id: true },
      });
      await db.notiz.update({ where: { id: notiz.id }, data: { aufgabeId: aufgabe.id } });
    }
    refresh();
    return { ok: alsAufgabe ? tn.gespeichertMitAufgabe : tn.gespeichert };
  });
}

/**
 * Schnelleingabe in den Listen Einheiten, Mieter und Leerstand: Notiz an der Einheit, intern sichtbar,
 * ohne Fälligkeit. Erscheint auch in der Notizübersicht und am Haus. Braucht kein Bearbeiten-Recht,
 * nur das Recht, Notizen zu schreiben (intern, nicht nur lesend, Bereich „Häuser“).
 */
export async function notizSchnell(einheitId: string, text: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t } = await schreibKontext("einheit");
    const inhalt = text.trim();
    if (!inhalt) throw new EingabeFehler(t.notizSpalte.leer);
    if (inhalt.length > MAX_TEXT) throw new EingabeFehler(fuelle(t.notizen.zuLang, { max: MAX_TEXT }));
    const bezug = await bezugFuer(kontext, "einheit", einheitId, t.notizen.objektFehlt);
    await db.notiz.create({
      data: { text: inhalt, ...bezug, sichtbarkeit: "INTERN", erstelltVonId: kontext.benutzer.id, erstelltVonName: kontext.benutzer.name } as never,
      select: { id: true },
    });
    refresh();
    return { ok: t.notizSpalte.gespeichert };
  });
}

/** Eigene Notiz (oder als Admin jede) laden und Objekt prüfen. */
async function eigeneNotiz(id: string) {
  const basis = await pruefeZugriff("uebersicht");
  const t = texte(basis.mandant.sprache);
  const n = await basis.db.notiz.findFirst({ where: { id }, select: { id: true, erstelltVonId: true, erwaehntId: true, gesellschaftId: true, hausId: true, kreditId: true, mieterId: true, einheitId: true, dokumentId: true, aufgabeId: true } });
  const b = n && notizBezug(n);
  if (!n || !b) throw new EingabeFehler(t.notizen.nichtGefunden);
  const { kontext, db } = await schreibKontext(b.art);
  await bezugFuer(kontext, b.art, b.id, t.notizen.nichtGefunden);
  return { kontext, db, t, n };
}

/** Fälligkeit als erledigt markieren (Verfasser, erwähnte Person oder Admin); die Notiz bleibt stehen. */
export async function notizErledigen(id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t, n } = await eigeneNotiz(id);
    if (kontext.rolle !== "ADMIN" && n.erstelltVonId !== kontext.benutzer.id && n.erwaehntId !== kontext.benutzer.id) throw new EingabeFehler(t.notizen.nurEigene);
    await db.notiz.update({ where: { id }, data: { erledigtAm: new Date(), erledigtVon: kontext.benutzer.name } });
    refresh();
    return { ok: t.notizen.erledigtOk };
  });
}

/** „Für Berichte“ umschalten (Verfasser oder Admin); nur an Gesellschaft, Haus oder Kredit. */
export async function notizFuerBerichte(id: string, an: boolean): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t, n } = await eigeneNotiz(id);
    if (kontext.rolle !== "ADMIN" && n.erstelltVonId !== kontext.benutzer.id) throw new EingabeFehler(t.notizen.nurEigene);
    const art = notizBezug(n)?.art;
    if (an && art !== "gesellschaft" && art !== "haus" && art !== "kredit") throw new EingabeFehler(t.notizen.fuerBerichteNur);
    await db.notiz.update({ where: { id }, data: { fuerBerichte: an } });
    refresh();
    return { ok: an ? t.notizen.fuerBerichteAn : t.notizen.fuerBerichteAus };
  });
}
export async function notizFuerBerichteFormular(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return notizFuerBerichte(String(fd.get("id") ?? ""), fd.get("an") === "1");
}

/** Löschen darf nur der Verfasser oder ein Admin; der alte Inhalt bleibt im Änderungsprotokoll. */
export async function notizLoeschen(id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t, n } = await eigeneNotiz(id);
    if (kontext.rolle !== "ADMIN" && n.erstelltVonId !== kontext.benutzer.id) throw new EingabeFehler(t.notizen.nurEigene);
    await db.notiz.delete({ where: { id } });
    refresh();
    return { ok: t.notizen.geloescht };
  });
}

/** Für `Formular` (Rückfrage beim Löschen): die ID steht im versteckten Feld `id`. */
export async function notizErledigenFormular(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return notizErledigen(String(fd.get("id") ?? ""));
}
export async function notizLoeschenFormular(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return notizLoeschen(String(fd.get("id") ?? ""));
}
