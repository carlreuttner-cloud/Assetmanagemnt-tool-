/**
 * Legt im Produktionsbetrieb den ersten Mandanten mit einem Administrator an (statt Testdaten).
 * Aufruf auf dem Server:
 *   docker compose -f deploy/docker-compose.prod.yml run --rm \
 *     -e ADMIN_EMAIL=... -e ADMIN_NAME="..." -e MANDANT_NAME="..." -e ADMIN_PASSWORT=... migrate npm run admin:anlegen
 * Das Passwort wird nur als Hash gespeichert und nicht ausgegeben. Bricht ab, wenn es schon Benutzer gibt.
 */
import "dotenv/config";
import { hash } from "@node-rs/argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { istDemoZugang } from "../src/lib/sicherheit/login-sperre";

async function main() {
  const email = (process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
  const name = (process.env.ADMIN_NAME ?? "").trim();
  const mandant = (process.env.MANDANT_NAME ?? "").trim();
  const passwort = process.env.ADMIN_PASSWORT ?? "";
  const fehler: string[] = [];
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || istDemoZugang(email)) fehler.push("ADMIN_EMAIL: gültige E-Mail-Adresse angeben (keine Demo-Adresse).");
  if (name.length < 2) fehler.push("ADMIN_NAME fehlt.");
  if (mandant.length < 2) fehler.push("MANDANT_NAME fehlt.");
  if (passwort.length < 14) fehler.push("ADMIN_PASSWORT: mindestens 14 Zeichen.");
  if (fehler.length) {
    console.error(fehler.join("\n"));
    process.exit(1);
  }
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try {
    if ((await db.benutzer.count()) > 0) {
      console.error("Es gibt bereits Benutzer. Weitere Benutzer legt der Administrator in der App an (Rechte).");
      process.exit(1);
    }
    const slug = mandant.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "mandant";
    const m = await db.mandant.create({ data: { name: mandant, slug } });
    const b = await db.benutzer.create({ data: { email, name, passwortHash: await hash(passwort) } });
    await db.mitgliedschaft.create({ data: { mandantId: m.id, benutzerId: b.id, rolle: "ADMIN" } });
    console.log(`Mandant „${mandant}“ mit Administrator ${email} angelegt.`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
