"use server";

import { refresh } from "next/cache";
import { fuelle, texte } from "@/i18n";
import { findeRaum, protokolliere } from "@/lib/daten/transaktionsraum";
import { EingabeFehler, fuehreAus, type AktionsErgebnis } from "@/lib/formular";
import { MAX_FRAGE, MAX_OFFENE_FRAGEN } from "@/lib/transaktionsraum";

/**
 * Frage der Gegenpartei, ohne Anmeldung. Der Schlüssel wird bei jedem Aufruf neu geprüft; gespeichert
 * wird nur im Raum des Schlüssels. Beantwortet wird erst nach Freigabe durch einen Mitarbeiter.
 */
export async function frageStellen(schluessel: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const raum = await findeRaum(String(schluessel));
    const t = texte(raum?.mandant.sprache);
    const te = t.transaktionen.extern;
    if (!raum || raum.status !== "aktiv" || !raum.fragenErlaubt) throw new EingabeFehler(te.ungueltig);
    const name = String(fd.get("name") ?? "").trim().slice(0, 120);
    const frage = String(fd.get("frage") ?? "").trim().slice(0, MAX_FRAGE);
    if (!name) throw new EingabeFehler(fuelle(t.fehler.pflichtfeld, { feld: te.name }));
    if (frage.length < 5) throw new EingabeFehler(fuelle(t.fehler.pflichtfeld, { feld: te.frage }));
    const offen = await raum.db.transaktionsfrage.count({ where: { raumId: raum.id, status: { in: ["OFFEN", "ENTWURF"] } } });
    if (offen >= MAX_OFFENE_FRAGEN) throw new EingabeFehler(fuelle(te.zuViele, { anzahl: offen }));
    const q = await raum.db.transaktionsfrage.create({ data: { raumId: raum.id, frage, gestelltVon: name } as never, select: { id: true } });
    await protokolliere(raum.db, raum.id, "FRAGE_GESTELLT", `${t.transaktionen.gegenparteiWer} (${name})`, { frageId: q.id });
    await raum.db.transaktionsraum.update({ where: { id: raum.id }, data: { zuletztGenutzt: new Date() } });
    refresh();
    return { ok: te.gestellt };
  });
}
