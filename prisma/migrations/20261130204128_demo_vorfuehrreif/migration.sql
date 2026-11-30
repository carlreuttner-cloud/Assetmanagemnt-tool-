-- CreateEnum
CREATE TYPE "MailversandStatus" AS ENUM ('ENTWURF', 'GESENDET', 'FEHLER');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "MarktArt" ADD VALUE 'MIETE_STELLPLATZ';
ALTER TYPE "MarktArt" ADD VALUE 'BODENRICHTWERT';
ALTER TYPE "MarktArt" ADD VALUE 'LEERSTAND';

-- CreateTable
CREATE TABLE "Vergleichsobjekt" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "hausId" TEXT NOT NULL,
    "art" "EinheitArt" NOT NULL,
    "bezeichnung" TEXT NOT NULL,
    "flaeche" DECIMAL(10,2),
    "mieteMonat" DECIMAL(14,2) NOT NULL,
    "entfernungM" INTEGER,
    "baujahr" INTEGER,
    "datum" DATE NOT NULL,
    "quelle" TEXT NOT NULL,
    "notiz" TEXT,
    "erstelltVon" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Vergleichsobjekt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Mailversand" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "anlass" TEXT NOT NULL,
    "an" TEXT NOT NULL,
    "cc" TEXT,
    "betreff" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "status" "MailversandStatus" NOT NULL DEFAULT 'ENTWURF',
    "fehler" TEXT,
    "hausverwaltungId" TEXT,
    "aufgabeId" TEXT,
    "mietverhaeltnisIds" TEXT[],
    "erstelltVon" TEXT NOT NULL,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "gesendetVon" TEXT,
    "gesendetAm" TIMESTAMP(3),
    "nachrichtId" TEXT,

    CONSTRAINT "Mailversand_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Vergleichsobjekt_mandantId_hausId_idx" ON "Vergleichsobjekt"("mandantId", "hausId");

-- CreateIndex
CREATE INDEX "Mailversand_mandantId_status_idx" ON "Mailversand"("mandantId", "status");

-- CreateIndex
CREATE INDEX "Mailversand_aufgabeId_idx" ON "Mailversand"("aufgabeId");

-- AddForeignKey
ALTER TABLE "Vergleichsobjekt" ADD CONSTRAINT "Vergleichsobjekt_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vergleichsobjekt" ADD CONSTRAINT "Vergleichsobjekt_hausId_fkey" FOREIGN KEY ("hausId") REFERENCES "Haus"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mailversand" ADD CONSTRAINT "Mailversand_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mailversand" ADD CONSTRAINT "Mailversand_hausverwaltungId_fkey" FOREIGN KEY ("hausverwaltungId") REFERENCES "Hausverwaltung"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mailversand" ADD CONSTRAINT "Mailversand_aufgabeId_fkey" FOREIGN KEY ("aufgabeId") REFERENCES "Aufgabe"("id") ON DELETE SET NULL ON UPDATE CASCADE;
