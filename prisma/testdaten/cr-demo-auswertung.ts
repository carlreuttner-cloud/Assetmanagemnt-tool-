/**
 * Ergänzung der CR Demo für die Ansichten „Auswertungen“, One-Pager und „Seit deinem letzten Login“:
 * gezeichnete Hausfotos (keine echten Bilder), einige Importvorgänge der letzten Tage und eine frühere
 * Anmeldung des Demo-Admins. Fasst nur den CR-Demo-Mandanten an.
 */
import { deflateSync } from "node:zlib";
import type { PrismaClient } from "../../src/generated/prisma/client";
import { speichere } from "../../src/lib/dateispeicher";

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(daten: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of daten) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function block(typ: string, daten: Uint8Array): Uint8Array {
  const kopf = new Uint8Array(8 + daten.length + 4);
  const sicht = new DataView(kopf.buffer);
  sicht.setUint32(0, daten.length);
  kopf.set([...typ].map((z) => z.charCodeAt(0)), 4);
  kopf.set(daten, 8);
  sicht.setUint32(8 + daten.length, crc32(kopf.subarray(4, 8 + daten.length)));
  return kopf;
}

const FASSADEN: Array<[number, number, number]> = [[226, 214, 190], [201, 178, 150], [214, 198, 201], [188, 200, 205], [232, 224, 208], [196, 168, 140], [210, 210, 200], [222, 196, 170]];

/** Einfache gezeichnete Hausansicht (PNG, 480 × 320): Himmel, Fassade, Fensterraster, Dach, Tür. */
export function hausbild(nummer: number): Uint8Array {
  const B = 480;
  const H = 320;
  const etagen = 3 + (nummer % 3);
  const achsen = 5 + (nummer % 4);
  const [fr, fg, fb] = FASSADEN[nummer % FASSADEN.length];
  const links = 60 + (nummer % 3) * 10;
  const rechts = B - links;
  const oben = 70 - (etagen - 3) * 12;
  const unten = 290;
  const roh = new Uint8Array(H * (1 + B * 3));
  for (let y = 0; y < H; y++) {
    const z = y * (1 + B * 3);
    for (let x = 0; x < B; x++) {
      let farbe: [number, number, number] = y > unten ? [150, 156, 160] : [190 + Math.round((y / H) * 40), 215 + Math.round((y / H) * 25), 240];
      if (x >= links && x < rechts && y >= oben && y <= unten) {
        farbe = [fr, fg, fb];
        const eh = (unten - oben) / etagen;
        const ab = (rechts - links) / achsen;
        const ex = (x - links) % ab;
        const ey = (y - oben) % eh;
        const erdgeschoss = y > unten - eh;
        const mitte = Math.floor(achsen / 2);
        const istTuer = erdgeschoss && Math.floor((x - links) / ab) === mitte;
        if (istTuer && ex > ab * 0.3 && ex < ab * 0.7 && ey > eh * 0.25) farbe = [96, 72, 56];
        else if (!istTuer && ex > ab * 0.25 && ex < ab * 0.75 && ey > eh * 0.25 && ey < eh * 0.75) farbe = (Math.floor((x - links) / ab) + Math.floor((y - oben) / eh) + nummer) % 5 === 0 ? [250, 236, 170] : [92, 112, 132];
      } else if (y < oben && y >= oben - 26 && x >= links - 8 && x < rechts + 8) {
        farbe = [120 + (nummer % 4) * 10, 74, 62];
      }
      roh.set(farbe, z + 1 + x * 3);
    }
  }
  const ihdr = new Uint8Array(13);
  const sicht = new DataView(ihdr.buffer);
  sicht.setUint32(0, B);
  sicht.setUint32(4, H);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const teile = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), block("IHDR", ihdr), block("IDAT", new Uint8Array(deflateSync(roh))), block("IEND", new Uint8Array(0))];
  const png = new Uint8Array(teile.reduce((s, t) => s + t.length, 0));
  let o = 0;
  for (const t of teile) {
    png.set(t, o);
    o += t.length;
  }
  return png;
}

export async function ergaenzeCrAuswertung(db: PrismaClient, mandantId: string, admin: { id: string; email: string }) {
  const haeuser = await db.haus.findMany({ where: { mandantId }, orderBy: { bezeichnung: "asc" }, select: { id: true, bezeichnung: true } });
  // Fotos: etwa jedes 13. Haus bleibt ohne Foto (Datenlücke zum Vorführen).
  const fotos = [];
  for (const [n, h] of haeuser.entries()) {
    if (n % 13 === 7) continue;
    const daten = hausbild(n);
    const speicherPfad = await speichere(mandantId, "fotos", "png", daten);
    fotos.push({ mandantId, hausId: h.id, speicherPfad, dateiname: `Ansicht ${h.bezeichnung} (Demo-Zeichnung).png`, mimeType: "image/png", groesseBytes: daten.length, beschreibung: "Gezeichnete Ansicht (Demo, kein echtes Foto)", reihenfolge: 0 });
  }
  await db.foto.createMany({ data: fotos });

  // Importvorgänge der letzten Tage (für „Seit deinem letzten Login“ und den Importverlauf)
  const vor = (tage: number, stunde: number) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - tage);
    d.setUTCHours(stunde, 15, 0, 0);
    return d;
  };
  const kredite = await db.kredit.findMany({ where: { mandantId }, orderBy: { bezeichnung: "asc" }, take: 2, select: { id: true } });
  await db.importvorgang.createMany({
    data: [
      { mandantId, art: "MIETERLISTE", dateiname: "Mieterliste November 2026 (Demo).xlsx", benutzerId: admin.id, hausId: haeuser[0]?.id, ergebnis: { ERSTELLT: 1, GEAENDERT: 3 }, erstelltAm: vor(1, 9) },
      { mandantId, art: "MIETERLISTE", dateiname: "Mieterliste November 2026 (Demo).xlsx", benutzerId: admin.id, hausId: haeuser[1]?.id, ergebnis: { GEAENDERT: 2 }, erstelltAm: vor(2, 14) },
      { mandantId, art: "KREDITBUCHUNGEN", dateiname: "Kontoauszug Darlehen 11-2026 (Demo).csv", benutzerId: admin.id, kreditId: kredite[0]?.id, ergebnis: { ERSTELLT: 2 }, erstelltAm: vor(3, 11) },
      { mandantId, art: "KREDITBUCHUNGEN", dateiname: "Kontoauszug Darlehen 11-2026 (Demo).csv", benutzerId: admin.id, kreditId: kredite[1]?.id, ergebnis: { ERSTELLT: 2 }, erstelltAm: vor(5, 10) },
    ],
  });

  // Frühere Anmeldung des Demo-Admins, damit „Seit deinem letzten Login“ einen Bezug hat.
  await db.anmeldeversuch.deleteMany({ where: { email: admin.email, grund: "DEMO" } });
  await db.anmeldeversuch.create({ data: { email: admin.email, erfolg: true, grund: "DEMO", zeit: vor(35, 8) } });
  console.log(`CR Demo Auswertung: ${fotos.length} gezeichnete Hausfotos, 4 Importvorgänge, frühere Anmeldung für ${admin.email}.`);
}
