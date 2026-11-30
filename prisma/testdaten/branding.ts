/**
 * Test-Branding für den Demo-Mandanten: Akzentfarbe, Fußzeile und ein schlichtes, im Code
 * erzeugtes Test-Logo (farbiges Rechteck als PNG, keine fremde Grafik).
 */
import { deflateSync } from "node:zlib";
import { speichere } from "../../src/lib/dateispeicher";
import { farbeAlsRgb } from "../../src/lib/branding";
import type { PrismaClient } from "../../src/generated/prisma/client";

export const TEST_FARBE = "#0f4c81";

function crc32(daten: Uint8Array): number {
  let c = ~0;
  for (const b of daten) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

function block(typ: string, inhalt: Buffer): Buffer {
  const kopf = Buffer.alloc(4);
  kopf.writeUInt32BE(inhalt.length);
  const typInhalt = Buffer.concat([Buffer.from(typ, "ascii"), inhalt]);
  const pruef = Buffer.alloc(4);
  pruef.writeUInt32BE(crc32(typInhalt));
  return Buffer.concat([kopf, typInhalt, pruef]);
}

/** Einfaches PNG (RGB, 8 Bit): Rand in der Akzentfarbe, innen ein heller Balken. */
export function testLogoPng(breite = 240, hoehe = 60, farbe = TEST_FARBE): Uint8Array {
  const { r, g, b } = farbeAlsRgb(farbe);
  const zeilen = Buffer.alloc((breite * 3 + 1) * hoehe);
  for (let y = 0; y < hoehe; y++) {
    const start = y * (breite * 3 + 1);
    zeilen[start] = 0;
    for (let x = 0; x < breite; x++) {
      const innen = x > 70 && x < breite - 12 && y > 24 && y < 36;
      const i = start + 1 + x * 3;
      zeilen[i] = innen ? 255 : Math.round(r * 255);
      zeilen[i + 1] = innen ? 255 : Math.round(g * 255);
      zeilen[i + 2] = innen ? 255 : Math.round(b * 255);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(breite, 0);
  ihdr.writeUInt32BE(hoehe, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return new Uint8Array(Buffer.concat([sig, block("IHDR", ihdr), block("IDAT", deflateSync(zeilen)), block("IEND", Buffer.alloc(0))]));
}

export async function legeBrandingAn(db: PrismaClient, mandantId: string) {
  const logoPfad = await speichere(mandantId, "branding", "png", testLogoPng());
  await db.mandantmarke.create({
    data: { mandantId, farbe: TEST_FARBE, fusszeile: "Demo Immobilien GmbH · Teststraße 1 · 10115 Berlin (Testdaten)", logoPfad, logoMime: "image/png", logoName: "test-logo.png" },
  });
}
