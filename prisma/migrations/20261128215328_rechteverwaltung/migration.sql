-- CreateEnum
CREATE TYPE "GruppenVorlage" AS ENUM ('INVESTOR', 'BANK', 'HAUSVERWALTUNG', 'MITARBEITER', 'ADMIN');

-- AlterEnum
ALTER TYPE "Rolle" ADD VALUE 'EXTERN';

-- CreateTable
CREATE TABLE "Benutzergruppe" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "beschreibung" TEXT,
    "vorlage" "GruppenVorlage",
    "alleDaten" BOOLEAN NOT NULL DEFAULT false,
    "bereiche" JSONB NOT NULL,
    "reiterAus" JSONB NOT NULL,
    "hausverwaltungsdetails" BOOLEAN NOT NULL DEFAULT true,
    "dokumenttypen" JSONB,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Benutzergruppe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Gruppenmitglied" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "gruppeId" TEXT NOT NULL,
    "mitgliedschaftId" TEXT NOT NULL,

    CONSTRAINT "Gruppenmitglied_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Einzelrecht" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "mitgliedschaftId" TEXT NOT NULL,
    "bereiche" JSONB,
    "reiter" JSONB,
    "hausverwaltungsdetails" BOOLEAN,
    "dokumenttypen" JSONB,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Einzelrecht_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Datenfreigabe" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "gruppeId" TEXT,
    "mitgliedschaftId" TEXT,
    "freigabe" BOOLEAN NOT NULL DEFAULT true,
    "portfolioId" TEXT,
    "gesellschaftId" TEXT,
    "hausId" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Datenfreigabe_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Benutzergruppe_mandantId_idx" ON "Benutzergruppe"("mandantId");

-- CreateIndex
CREATE UNIQUE INDEX "Benutzergruppe_mandantId_name_key" ON "Benutzergruppe"("mandantId", "name");

-- CreateIndex
CREATE INDEX "Gruppenmitglied_mandantId_idx" ON "Gruppenmitglied"("mandantId");

-- CreateIndex
CREATE INDEX "Gruppenmitglied_mitgliedschaftId_idx" ON "Gruppenmitglied"("mitgliedschaftId");

-- CreateIndex
CREATE UNIQUE INDEX "Gruppenmitglied_gruppeId_mitgliedschaftId_key" ON "Gruppenmitglied"("gruppeId", "mitgliedschaftId");

-- CreateIndex
CREATE UNIQUE INDEX "Einzelrecht_mitgliedschaftId_key" ON "Einzelrecht"("mitgliedschaftId");

-- CreateIndex
CREATE INDEX "Einzelrecht_mandantId_idx" ON "Einzelrecht"("mandantId");

-- CreateIndex
CREATE INDEX "Datenfreigabe_mandantId_idx" ON "Datenfreigabe"("mandantId");

-- CreateIndex
CREATE INDEX "Datenfreigabe_gruppeId_idx" ON "Datenfreigabe"("gruppeId");

-- CreateIndex
CREATE INDEX "Datenfreigabe_mitgliedschaftId_idx" ON "Datenfreigabe"("mitgliedschaftId");

-- AddForeignKey
ALTER TABLE "Benutzergruppe" ADD CONSTRAINT "Benutzergruppe_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Gruppenmitglied" ADD CONSTRAINT "Gruppenmitglied_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Gruppenmitglied" ADD CONSTRAINT "Gruppenmitglied_gruppeId_fkey" FOREIGN KEY ("gruppeId") REFERENCES "Benutzergruppe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Gruppenmitglied" ADD CONSTRAINT "Gruppenmitglied_mitgliedschaftId_fkey" FOREIGN KEY ("mitgliedschaftId") REFERENCES "Mitgliedschaft"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Einzelrecht" ADD CONSTRAINT "Einzelrecht_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Einzelrecht" ADD CONSTRAINT "Einzelrecht_mitgliedschaftId_fkey" FOREIGN KEY ("mitgliedschaftId") REFERENCES "Mitgliedschaft"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Datenfreigabe" ADD CONSTRAINT "Datenfreigabe_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Datenfreigabe" ADD CONSTRAINT "Datenfreigabe_gruppeId_fkey" FOREIGN KEY ("gruppeId") REFERENCES "Benutzergruppe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Datenfreigabe" ADD CONSTRAINT "Datenfreigabe_mitgliedschaftId_fkey" FOREIGN KEY ("mitgliedschaftId") REFERENCES "Mitgliedschaft"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Datenfreigabe" ADD CONSTRAINT "Datenfreigabe_portfolioId_fkey" FOREIGN KEY ("portfolioId") REFERENCES "Portfolio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Datenfreigabe" ADD CONSTRAINT "Datenfreigabe_gesellschaftId_fkey" FOREIGN KEY ("gesellschaftId") REFERENCES "Gesellschaft"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Datenfreigabe" ADD CONSTRAINT "Datenfreigabe_hausId_fkey" FOREIGN KEY ("hausId") REFERENCES "Haus"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Bisherige Rollen in Benutzergruppen überführen: je Mandant eine Gruppe je Rolle (aus der Vorlage),
-- jede Mitgliedschaft wird Mitglied der Gruppe ihrer Rolle. Bisherige Zuweisungen bleiben als Freigaben gültig.
INSERT INTO "Benutzergruppe" ("id", "mandantId", "name", "beschreibung", "vorlage", "alleDaten", "bereiche", "reiterAus", "hausverwaltungsdetails", "dokumenttypen", "erstelltAm", "geaendertAm")
SELECT gen_random_uuid()::text, m."id", 'Admin', 'Aus der bisherigen Rolle übernommen', 'ADMIN'::"GruppenVorlage", true, '{"uebersicht":"schreiben","gesellschaften":"schreiben","haeuser":"schreiben","mieter":"schreiben","dokumente":"schreiben","szenarien":"schreiben","berichte":"schreiben","import":"schreiben","kiAssistent":"schreiben","suche":"schreiben","benutzerverwaltung":"schreiben","investorenportal":"schreiben"}'::jsonb, '[]'::jsonb, true, NULL, NOW(), NOW()
FROM "Mandant" m WHERE EXISTS (SELECT 1 FROM "Mitgliedschaft" x WHERE x."mandantId" = m."id" AND x."rolle" = 'ADMIN'::"Rolle");
INSERT INTO "Gruppenmitglied" ("id", "mandantId", "gruppeId", "mitgliedschaftId")
SELECT gen_random_uuid()::text, x."mandantId", g."id", x."id" FROM "Mitgliedschaft" x JOIN "Benutzergruppe" g ON g."mandantId" = x."mandantId" AND g."name" = 'Admin' WHERE x."rolle" = 'ADMIN'::"Rolle";
INSERT INTO "Benutzergruppe" ("id", "mandantId", "name", "beschreibung", "vorlage", "alleDaten", "bereiche", "reiterAus", "hausverwaltungsdetails", "dokumenttypen", "erstelltAm", "geaendertAm")
SELECT gen_random_uuid()::text, m."id", 'Mitarbeiter', 'Aus der bisherigen Rolle übernommen', 'MITARBEITER'::"GruppenVorlage", true, '{"uebersicht":"schreiben","gesellschaften":"schreiben","haeuser":"schreiben","mieter":"schreiben","dokumente":"schreiben","szenarien":"schreiben","berichte":"schreiben","import":"schreiben","kiAssistent":"schreiben","suche":"lesen","investorenportal":"lesen"}'::jsonb, '[]'::jsonb, true, NULL, NOW(), NOW()
FROM "Mandant" m WHERE EXISTS (SELECT 1 FROM "Mitgliedschaft" x WHERE x."mandantId" = m."id" AND x."rolle" = 'MITARBEITER'::"Rolle");
INSERT INTO "Gruppenmitglied" ("id", "mandantId", "gruppeId", "mitgliedschaftId")
SELECT gen_random_uuid()::text, x."mandantId", g."id", x."id" FROM "Mitgliedschaft" x JOIN "Benutzergruppe" g ON g."mandantId" = x."mandantId" AND g."name" = 'Mitarbeiter' WHERE x."rolle" = 'MITARBEITER'::"Rolle";
INSERT INTO "Benutzergruppe" ("id", "mandantId", "name", "beschreibung", "vorlage", "alleDaten", "bereiche", "reiterAus", "hausverwaltungsdetails", "dokumenttypen", "erstelltAm", "geaendertAm")
SELECT gen_random_uuid()::text, m."id", 'Hausverwaltung', 'Aus der bisherigen Rolle übernommen', 'HAUSVERWALTUNG'::"GruppenVorlage", false, '{"import":"schreiben"}'::jsonb, '[]'::jsonb, true, NULL, NOW(), NOW()
FROM "Mandant" m WHERE EXISTS (SELECT 1 FROM "Mitgliedschaft" x WHERE x."mandantId" = m."id" AND x."rolle" = 'HAUSVERWALTUNG'::"Rolle");
INSERT INTO "Gruppenmitglied" ("id", "mandantId", "gruppeId", "mitgliedschaftId")
SELECT gen_random_uuid()::text, x."mandantId", g."id", x."id" FROM "Mitgliedschaft" x JOIN "Benutzergruppe" g ON g."mandantId" = x."mandantId" AND g."name" = 'Hausverwaltung' WHERE x."rolle" = 'HAUSVERWALTUNG'::"Rolle";
INSERT INTO "Benutzergruppe" ("id", "mandantId", "name", "beschreibung", "vorlage", "alleDaten", "bereiche", "reiterAus", "hausverwaltungsdetails", "dokumenttypen", "erstelltAm", "geaendertAm")
SELECT gen_random_uuid()::text, m."id", 'Investoren', 'Aus der bisherigen Rolle übernommen', 'INVESTOR'::"GruppenVorlage", false, '{"uebersicht":"lesen","gesellschaften":"lesen","haeuser":"lesen","mieter":"lesen","dokumente":"lesen","szenarien":"lesen","berichte":"lesen","kiAssistent":"lesen","suche":"lesen","investorenportal":"lesen"}'::jsonb, '[]'::jsonb, true, NULL, NOW(), NOW()
FROM "Mandant" m WHERE EXISTS (SELECT 1 FROM "Mitgliedschaft" x WHERE x."mandantId" = m."id" AND x."rolle" = 'INVESTOR'::"Rolle");
INSERT INTO "Gruppenmitglied" ("id", "mandantId", "gruppeId", "mitgliedschaftId")
SELECT gen_random_uuid()::text, x."mandantId", g."id", x."id" FROM "Mitgliedschaft" x JOIN "Benutzergruppe" g ON g."mandantId" = x."mandantId" AND g."name" = 'Investoren' WHERE x."rolle" = 'INVESTOR'::"Rolle";

