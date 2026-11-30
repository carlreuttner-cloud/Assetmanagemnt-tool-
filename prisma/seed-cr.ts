/**
 * Legt nur den Demo-Mandanten „CR Demo Immobilien GmbH“ neu an; alle anderen Mandanten und
 * Benutzer bleiben unverändert. Löscht vorher nur diesen Mandanten (Slug „cr-demo“), seinen
 * Benutzer (admin@, gutachter@ und sued@cr-demo.local) und seine hochgeladenen Dateien.
 *
 * Start: `npm run db:seed:cr` (Docker: `docker compose run --rm migrate npm run db:seed:cr`)
 */
import "dotenv/config";
import { rm } from "node:fs/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import { hash } from "@node-rs/argon2";
import { PrismaClient } from "../src/generated/prisma/client";
import { pfadAufDisk } from "../src/lib/dateispeicher";
import { CR_ADMIN_EMAIL, CR_DEMO_NUTZER, CR_SLUG, legeCrDemoAn } from "./testdaten/cr-demo-anlegen";

if (process.env.NODE_ENV === "production" || process.env.PRODUKTION === "1") {
  throw new Error("Der CR-Seed löscht den Mandanten „CR Demo Immobilien GmbH“ und darf nicht in Produktion laufen.");
}

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const DEMO_PASSWORT = process.env.SEED_PASSWORT ?? "";
if (!DEMO_PASSWORT || DEMO_PASSWORT === "bitte-ersetzen") {
  throw new Error("Bitte SEED_PASSWORT in der .env setzen (Passwort für die Demo-Benutzer).");
}

async function main() {
  const alt = await db.mandant.findUnique({ where: { slug: CR_SLUG }, select: { id: true } });
  if (alt) {
    // Kredite verweisen mit RESTRICT auf ihre Gesellschaft, daher zuerst die Kredite löschen.
    await db.kredit.deleteMany({ where: { mandantId: alt.id } });
    await db.mandant.delete({ where: { id: alt.id } });
    await rm(pfadAufDisk(alt.id), { recursive: true, force: true });
  }
  await db.benutzer.deleteMany({ where: { email: { in: [CR_ADMIN_EMAIL, ...CR_DEMO_NUTZER.map((n) => n.email)] } } });

  const passwortHash = await hash(DEMO_PASSWORT);
  // admin@demo.local kann per Mandantenwechsel ebenfalls hinein, falls es den Benutzer gibt.
  const demoAdmin = await db.benutzer.findUnique({ where: { email: "admin@demo.local" }, select: { id: true } });
  await legeCrDemoAn(db, passwortHash, demoAdmin ? [demoAdmin.id] : []);
}

main()
  .catch((fehler) => {
    console.error(fehler);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
