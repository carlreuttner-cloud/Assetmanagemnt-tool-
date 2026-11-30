"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { imAusschnitt, sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { erlaubt } from "@/lib/daten/portfolio";
import { ANNAHMEN } from "@/lib/dcf";
import { zuText } from "@/lib/geld";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";

async function schreibKontext(hausId: string) {
  const kontext = await pruefeZugriff("szenarien", "schreiben");
  const sicht = await sichtbarkeit(kontext);
  const t = texte(kontext.mandant.sprache);
  const h = await kontext.db.haus.findFirst({ where: { id: erlaubt(sicht.hausIds, hausId), gesellschaftId: erlaubt(sicht.gesellschaftIds) }, select: { id: true } });
  // Rechnungen zählen zu den Bewertungen: außerhalb dieses Ausschnitts nichts anlegen oder ändern.
  if (!h || !imAusschnitt(kontext, "bewertung", { hausId })) throw new EingabeFehler(t.dcf.hausFehlt);
  return { db: kontext.db, t, sprache: kontext.mandant.sprache };
}

/** Speichert nur die Annahmen; alle müssen angegeben sein. */
export async function dcfSpeichern(hausId: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  let ziel = "";
  const ergebnis = await fuehreAus(async () => {
    const { db, t, sprache } = await schreibKontext(hausId);
    const td = t.dcf;
    const f = formularLeser(fd, sprache);
    const haltedauerText = f.pflicht("haltedauer", td.felder.haltedauer);
    const haltedauer = Number(haltedauerText);
    if (!Number.isInteger(haltedauer) || haltedauer < 1 || haltedauer > 30) throw new EingabeFehler(fuelle(t.fehler.zahl, { feld: td.felder.haltedauer }));
    const werte: Record<string, string> = {};
    for (const k of ANNAHMEN) {
      if (k === "haltedauer") continue;
      const w = k === "instandhaltungQm" ? f.betragOptional(k, td.felder[k]) : f.prozentOptional(k, td.felder[k]);
      if (w === null) throw new EingabeFehler(fuelle(t.fehler.pflichtfeld, { feld: td.felder[k] }));
      werte[k] = zuText(w)!;
    }
    const neu = await db.dcfRechnung.create({
      data: {
        hausId,
        name: f.pflicht("name", td.speichernName).slice(0, 200),
        haltedauer,
        ...werte,
        leerstandEinrechnen: fd.get("leer") === "1",
        notiz: f.text("notiz"),
      } as never,
    });
    ziel = `/dcf?h=${hausId}&r=${neu.id}`;
  });
  if (ergebnis.fehler) return ergebnis;
  redirect(ziel);
}

export async function dcfLoeschen(hausId: string, id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { db, t } = await schreibKontext(hausId);
    const { count } = await db.dcfRechnung.deleteMany({ where: { id, hausId } });
    if (count === 0) throw new EingabeFehler(t.dcf.rechnungFehlt);
    refresh();
  });
}
