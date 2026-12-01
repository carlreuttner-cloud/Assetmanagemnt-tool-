/**
 * CR Demo: befristete Mietminderungen, ein unerklärter Mietrückgang und Notizen an Leerständen
 * (für Mieterhöhungen → Mietänderungen und die Spalte „Notizen“). Läuft nach dem Anlegen der
 * Mieterlisten und ändert nur Zeilen dieses Mandanten; alles frei erfunden.
 *
 * - zwei beendete Minderungen: Miete sinkt für einige Monate und kehrt auf den alten Wert zurück
 *   (eine nur als Vorschlag, eine bestätigt mit Grund; bei der bestätigten steht die „letzte
 *   Mieterhöhung“ fälschlich auf dem Ende der Minderung, damit der Fristhinweis sichtbar wird)
 * - zwei laufende Minderungen mit gespeicherter Entscheidung (Grund, Zeitraum bis, Notiz)
 * - ein unerklärter Mietrückgang ohne Rückkehr (bleibt „Mietrückgang prüfen“)
 * - Notizen an mehreren leeren Einheiten
 */
import type { MinderungGrund, PrismaClient } from "../../src/generated/prisma/client";
import { CR_HEUTE } from "./cr-demo";

const tag = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const gerundet = (x: number) => Math.round(x * 100) / 100;

type Zeile = { id: string; stichtag: string; soll: number; ist: number | null };

export async function ergaenzeCrMinderungen(db: PrismaClient, mandantId: string, admin: { id: string; name: string }) {
  const heute = tag(CR_HEUTE);
  // laufende Wohnungs-Mietverhältnisse mit mindestens drei Jahren Mieterlisten, fest sortiert
  const mvs = await db.mietverhaeltnis.findMany({
    where: { mandantId, ende: null, beginn: { lte: tag("2022-06-30") }, indexmiete: false, einheit: { art: "WOHNUNG" } },
    select: { id: true, einheitId: true, beginn: true, sollMiete: true, istMiete: true, einheit: { select: { bezeichnung: true, hausId: true, haus: { select: { bezeichnung: true } } } } },
  });
  mvs.sort((a, b) => (a.einheit.haus.bezeichnung + a.einheit.bezeichnung).localeCompare(b.einheit.haus.bezeichnung + b.einheit.bezeichnung, "de"));

  const zeilenFuer = async (mv: (typeof mvs)[number]): Promise<Zeile[]> => {
    const z = await db.mieterstandZeile.findMany({
      where: { mandantId, einheitId: mv.einheitId, beginn: mv.beginn, sollMiete: { not: null }, NOT: { leer: true } },
      select: { id: true, sollMiete: true, istMiete: true, stand: { select: { stichtag: true } } },
    });
    return z
      .map((x) => ({ id: x.id, stichtag: iso(x.stand.stichtag), soll: Number(x.sollMiete), ist: x.istMiete === null ? null : Number(x.istMiete) }))
      .sort((a, b) => (a.stichtag < b.stichtag ? -1 : 1));
  };

  /** Sucht ein Fenster aus `laenge` + 2 Monaten mit gleicher Miete, das `endeVorHeute` Listen vor dem letzten Stand endet. */
  const fenster = (z: Zeile[], laenge: number, endeVorHeute: number): number | null => {
    for (let start = z.length - endeVorHeute - laenge - 1; start >= 1; start--) {
      const teil = z.slice(start - 1, start + laenge + 1);
      if (teil.length === laenge + 2 && teil.every((x) => x.soll === teil[0].soll)) return start;
    }
    return null;
  };

  const setze = async (zeilen: Zeile[], faktor: number) => {
    for (const x of zeilen) {
      const neu = gerundet(x.soll * faktor);
      await db.mieterstandZeile.update({ where: { id: x.id }, data: { sollMiete: neu.toFixed(2), istMiete: x.ist === null ? null : Math.min(x.ist, neu).toFixed(2) } });
    }
  };

  const benutzt = new Set<string>();
  const waehle = async (versatz: number, pruefe: (z: Zeile[]) => boolean) => {
    for (let i = versatz; i < mvs.length; i++) {
      const mv = mvs[i];
      if (benutzt.has(mv.einheit.hausId)) continue;
      const z = await zeilenFuer(mv);
      if (z.length >= 24 && pruefe(z)) {
        benutzt.add(mv.einheit.hausId);
        return { mv, z };
      }
    }
    return null;
  };
  const entscheidung = (mvId: string, datum: string, grund: MinderungGrund | null, von: string | null, bis: string | null, notiz: string | null) => ({
    mandantId, mietverhaeltnisId: mvId, datum: tag(datum), art: "BEFRISTETE_MINDERUNG" as const, minderungGrund: grund,
    minderungVon: von ? tag(von) : null, minderungBis: bis ? tag(bis) : null, notiz, entschiedenVonId: admin.id, entschiedenVon: admin.name, entschiedenAm: new Date("2026-11-20T09:30:00.000Z"),
  });

  // 1) beendete Minderung, nur Vorschlag (noch nicht bestätigt): 5 Monate −15 %
  const a = await waehle(0, (z) => fenster(z, 5, 12) !== null);
  if (a) {
    const s = fenster(a.z, 5, 12)!;
    await setze(a.z.slice(s, s + 5), 0.85);
  }

  // 2) beendete Minderung, bestätigt (Mangel Heizung): 4 Monate −20 %; „letzte Mieterhöhung“ steht auf dem Ende
  const b = await waehle(7, (z) => fenster(z, 4, 6) !== null);
  if (b) {
    const s = fenster(b.z, 4, 6)!;
    await setze(b.z.slice(s, s + 4), 0.8);
    await db.mietaenderung.create({ data: entscheidung(b.mv.id, b.z[s].stichtag, "MANGEL", b.z[s].stichtag, b.z[s + 3].stichtag, "Heizungsausfall im Winter, Minderung 20 % bis zur Reparatur (Demo).") });
    await db.mietverhaeltnis.update({ where: { id: b.mv.id }, data: { letzteMieterhoehung: tag(b.z[s + 4].stichtag) } });
  }

  // 3) und 4) laufende Minderungen mit gespeicherter Entscheidung: letzte Listen gemindert, Soll im Vertrag ebenso
  const laufend: Array<{ versatz: number; monate: number; faktor: number; grund: MinderungGrund; bis: string; notiz: string }> = [
    { versatz: 14, monate: 3, faktor: 0.9, grund: "SCHADEN", bis: "2027-02-28", notiz: "Wasserschaden im Bad, Minderung 10 % bis Abschluss der Sanierung (Demo)." },
    { versatz: 21, monate: 2, faktor: 0.75, grund: "KLAGE", bis: "2027-06-30", notiz: "Mieter klagt wegen Baulärm, Minderung 25 % bis zum Urteil (Demo)." },
  ];
  for (const l of laufend) {
    const c = await waehle(l.versatz, (z) => z.slice(-(l.monate + 1)).every((x) => x.soll === z[z.length - 1].soll));
    if (!c) continue;
    const teil = c.z.slice(-l.monate);
    await setze(teil, l.faktor);
    const gemindert = gerundet(Number(c.mv.sollMiete) * l.faktor).toFixed(2);
    await db.mietverhaeltnis.update({ where: { id: c.mv.id }, data: { sollMiete: gemindert, istMiete: gemindert } });
    await db.mietaenderung.create({ data: entscheidung(c.mv.id, teil[0].stichtag, l.grund, teil[0].stichtag, l.bis, l.notiz) });
  }

  // 5) unerklärter Mietrückgang: seit 4 Listen −7 %, ohne Rückkehr und ohne Entscheidung
  const d = await waehle(28, (z) => z.slice(-5).every((x) => x.soll === z[z.length - 1].soll));
  if (d) {
    await setze(d.z.slice(-4), 0.93);
    const neu = gerundet(Number(d.mv.sollMiete) * 0.93).toFixed(2);
    await db.mietverhaeltnis.update({ where: { id: d.mv.id }, data: { sollMiete: neu, istMiete: neu } });
  }

  // Notizen an leeren Einheiten (heute ohne laufendes Mietverhältnis)
  const leer = await db.einheit.findMany({
    where: { mandantId, art: { in: ["WOHNUNG", "GEWERBE"] }, mietverhaeltnisse: { none: { beginn: { lte: heute }, OR: [{ ende: null }, { ende: { gte: heute } }] } } },
    select: { id: true, bezeichnung: true, hausId: true, haus: { select: { bezeichnung: true, gesellschaftId: true } } },
  });
  leer.sort((x, y) => (x.haus.bezeichnung + x.bezeichnung).localeCompare(y.haus.bezeichnung + y.bezeichnung, "de"));
  const texte = [
    ["Besichtigung am 4.12. mit zwei Interessenten vereinbart.", "Makler beauftragt, Exposé ist online."],
    ["Bad muss vor Neuvermietung saniert werden, Angebot liegt vor."],
    ["Interessent hat Unterlagen eingereicht, Bonitätsprüfung läuft."],
    ["Leerstand wegen Strangsanierung bis Ende Januar.", "Handwerker-Termin verschoben, neue Planung folgt.", "Hausverwaltung um Kostenschätzung gebeten."],
    ["Miete laut Marktvergleich zu hoch angesetzt, neue Zielmiete prüfen."],
    ["Gewerbefläche: Anfrage einer Arztpraxis, Gespräch nächste Woche."],
  ];
  const notizen = leer.filter((_, i) => i % 3 === 0).slice(0, texte.length).flatMap((e, i) =>
    texte[i].map((text, j) => ({
      mandantId, text, einheitId: e.id, hausId: e.hausId, gesellschaftId: e.haus.gesellschaftId, sichtbarkeit: "INTERN" as const,
      erstelltVonId: admin.id, erstelltVonName: admin.name, erstelltAm: new Date(heute.getTime() - (10 + i * 3 + j * 9) * 86_400_000),
    })),
  );
  await db.notiz.createMany({ data: notizen });

  console.log(`CR Demo: Minderungen ${[a, b].filter(Boolean).length} beendet, ${laufend.length} laufend, Rückgang ${d ? 1 : 0}, ${notizen.length} Notizen an Leerständen.`);
}
