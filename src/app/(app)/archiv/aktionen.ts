"use server";

import { refresh } from "next/cache";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { fruehestesFristende, istVertrag, vergleichePruefsumme } from "@/lib/archiv";
import { lese } from "@/lib/dateispeicher";
import { alsDbDatum, heute, isoDatum } from "@/lib/datum";
import { dokumentFilter } from "@/lib/daten/dateien";
import { formatierer } from "@/lib/format";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";

async function schreibKontext() {
  const kontext = await pruefeZugriff("dokumente", "schreiben");
  return { kontext, sicht: await sichtbarkeit(kontext), db: kontext.db, t: texte(kontext.mandant.sprache) };
}

/**
 * Archiviert ein bestätigtes Dokument: Datei und Prüfsumme bleiben unverändert, Löschen ist bis zum
 * Ende der Aufbewahrungsfrist gesperrt. Änderungen an den Angaben stehen im Änderungsprotokoll.
 */
export async function dokumentArchivieren(id: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, sicht, db, t } = await schreibKontext();
    const ta = t.archiv;
    const d = await db.dokument.findFirst({ where: { id, ...dokumentFilter(sicht) }, select: { id: true, bestaetigt: true, archiviertAm: true, pruefsumme: true } });
    if (!d) throw new EingabeFehler(t.fehler.unbekannt);
    if (!d.bestaetigt) throw new EingabeFehler(ta.nurBestaetigt);
    if (d.archiviertAm) throw new EingabeFehler(ta.schonArchiviert);
    if (!d.pruefsumme) throw new EingabeFehler(ta.ohnePruefsumme);
    const f = formularLeser(fd, kontext.mandant.sprache);
    // Unbefristet: Löschen bleibt gesperrt, bis ein Admin ein Fristende setzt (Verträge: Standard).
    if (fd.get("unbefristet") === "on") {
      await db.dokument.update({ where: { id }, data: { archiviertAm: new Date(), archiviertVon: kontext.benutzer.name, aufbewahrenBis: null } });
      refresh();
      return { ok: ta.archiviertUnbefristet };
    }
    const bis = f.datum("aufbewahrenBis", ta.aufbewahrenBis);
    if (bis < heute()) throw new EingabeFehler(ta.fristVergangen);
    await db.dokument.update({ where: { id }, data: { archiviertAm: new Date(), archiviertVon: kontext.benutzer.name, aufbewahrenBis: alsDbDatum(bis) } });
    refresh();
    return { ok: fuelle(ta.archiviert, { datum: bis }) };
  });
}

/**
 * Verlängert die Frist eines archivierten Dokuments oder macht sie unbefristet (verkürzen ist nicht möglich).
 * Ausnahme: Für ein unbefristet archiviertes Dokument darf nur ein Admin ein Fristende setzen, bei Verträgen
 * frühestens zum Ende der Mindestfrist.
 */
export async function fristVerlaengern(id: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, sicht, db, t } = await schreibKontext();
    const ta = t.archiv;
    const d = await db.dokument.findFirst({ where: { id, ...dokumentFilter(sicht), archiviertAm: { not: null } }, select: { aufbewahrenBis: true, kategorie: true, dokumentDatum: true } });
    if (!d) throw new EingabeFehler(t.fehler.unbekannt);
    if (fd.get("unbefristet") === "on") {
      await db.dokument.update({ where: { id }, data: { aufbewahrenBis: null } });
      refresh();
      return { ok: t.allgemein.gespeichert };
    }
    const bis = formularLeser(fd, kontext.mandant.sprache).datum("aufbewahrenBis", ta.aufbewahrenBis);
    if (!d.aufbewahrenBis) {
      if (kontext.rolle !== "ADMIN" || kontext.rechte.nurLesen) throw new EingabeFehler(ta.nurAdminFristende);
      const frueh = fruehestesFristende(d.kategorie, isoDatum(d.dokumentDatum), heute());
      if (bis < frueh) throw new EingabeFehler(fuelle(istVertrag(d.kategorie) ? ta.vorMindestfrist : ta.fristVergangen, { datum: formatierer(kontext.mandant).datum(frueh) }));
    } else if (alsDbDatum(bis).getTime() < d.aufbewahrenBis.getTime()) throw new EingabeFehler(ta.nichtVerkuerzen);
    await db.dokument.update({ where: { id }, data: { aufbewahrenBis: alsDbDatum(bis) } });
    refresh();
    return { ok: t.allgemein.gespeichert };
  });
}

/** Berechnet die Prüfsumme jeder archivierten Datei im sichtbaren Ausschnitt neu und speichert das Ergebnis. */
export async function archivPruefen(): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, sicht, db, t } = await schreibKontext();
    const start = performance.now();
    const dokumente = await db.dokument.findMany({ where: { ...dokumentFilter(sicht), archiviertAm: { not: null } }, select: { id: true, titel: true, speicherPfad: true, pruefsumme: true } });
    const abweichend: Array<{ dokumentId: string; titel: string; grund: string }> = [];
    for (const d of dokumente) {
      const inhalt = await lese(d.speicherPfad).catch(() => null);
      const ergebnis = vergleichePruefsumme(d.pruefsumme, inhalt ? new Uint8Array(inhalt) : null);
      if (ergebnis !== "ok") abweichend.push({ dokumentId: d.id, titel: d.titel, grund: ergebnis });
    }
    await db.archivpruefung.create({ data: { benutzer: kontext.benutzer.name, anzahl: dokumente.length, abweichend: abweichend as never, dauerMs: Math.round(performance.now() - start) } as never });
    refresh();
    if (abweichend.length) throw new EingabeFehler(fuelle(t.archiv.pruefungFehler, { anzahl: abweichend.length, gesamt: dokumente.length }));
    return { ok: fuelle(t.archiv.pruefungOk, { anzahl: dokumente.length }) };
  });
}
