-- CreateEnum
CREATE TYPE "ImportQuelle" AS ENUM ('FENSTER', 'HOCHLADEN', 'UPLOAD_LINK', 'IMPORT_ADRESSE', 'TEAM_POSTFACH', 'API');

-- CreateEnum
CREATE TYPE "ImportStatus" AS ENUM ('VORSCHLAG', 'UEBERNOMMEN', 'TEILWEISE_ABGELEHNT', 'ABGELEHNT', 'RUECKGAENGIG');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ImportArt" ADD VALUE 'VERSICHERUNGEN';
ALTER TYPE "ImportArt" ADD VALUE 'HV_BERICHT';
ALTER TYPE "ImportArt" ADD VALUE 'VERTRAG';
ALTER TYPE "ImportArt" ADD VALUE 'EINZELWERT';
ALTER TYPE "ImportArt" ADD VALUE 'BANKANGEBOT';
ALTER TYPE "ImportArt" ADD VALUE 'STAMMDATEN';
ALTER TYPE "ImportArt" ADD VALUE 'DOKUMENT';

-- AlterTable
ALTER TABLE "Aenderungsprotokoll" ADD COLUMN     "fundstelle" TEXT,
ADD COLUMN     "importReihenfolge" INTEGER,
ADD COLUMN     "importvorgangId" TEXT;

-- AlterTable
ALTER TABLE "Importvorgang" ADD COLUMN     "automatisch" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "dokumentId" TEXT,
ADD COLUMN     "eingangId" TEXT,
ADD COLUMN     "gesellschaftId" TEXT,
ADD COLUMN     "quelle" "ImportQuelle" NOT NULL DEFAULT 'HOCHLADEN',
ADD COLUMN     "rueckgaengigAm" TIMESTAMP(3),
ADD COLUMN     "rueckgaengigVonId" TEXT,
ADD COLUMN     "status" "ImportStatus" NOT NULL DEFAULT 'UEBERNOMMEN',
ADD COLUMN     "zusammenfassung" TEXT;

-- CreateTable
CREATE TABLE "Spaltenzuordnung" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "importArt" "ImportArt" NOT NULL,
    "hausverwaltungId" TEXT,
    "absenderSchluessel" TEXT NOT NULL,
    "zuordnung" JSONB NOT NULL,
    "zuletztGenutzt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Spaltenzuordnung_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Spaltenzuordnung_hausverwaltungId_idx" ON "Spaltenzuordnung"("hausverwaltungId");

-- CreateIndex
CREATE UNIQUE INDEX "Spaltenzuordnung_mandantId_importArt_absenderSchluessel_key" ON "Spaltenzuordnung"("mandantId", "importArt", "absenderSchluessel");

-- CreateIndex
CREATE INDEX "Aenderungsprotokoll_importvorgangId_importReihenfolge_idx" ON "Aenderungsprotokoll"("importvorgangId", "importReihenfolge");

-- CreateIndex
CREATE UNIQUE INDEX "Importvorgang_rueckgaengigVonId_key" ON "Importvorgang"("rueckgaengigVonId");

-- CreateIndex
CREATE INDEX "Importvorgang_gesellschaftId_idx" ON "Importvorgang"("gesellschaftId");

-- CreateIndex
CREATE INDEX "Importvorgang_dokumentId_idx" ON "Importvorgang"("dokumentId");

-- CreateIndex
CREATE INDEX "Importvorgang_eingangId_idx" ON "Importvorgang"("eingangId");

-- AddForeignKey
ALTER TABLE "Aenderungsprotokoll" ADD CONSTRAINT "Aenderungsprotokoll_importvorgangId_fkey" FOREIGN KEY ("importvorgangId") REFERENCES "Importvorgang"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Importvorgang" ADD CONSTRAINT "Importvorgang_gesellschaftId_fkey" FOREIGN KEY ("gesellschaftId") REFERENCES "Gesellschaft"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Importvorgang" ADD CONSTRAINT "Importvorgang_dokumentId_fkey" FOREIGN KEY ("dokumentId") REFERENCES "Dokument"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Importvorgang" ADD CONSTRAINT "Importvorgang_eingangId_fkey" FOREIGN KEY ("eingangId") REFERENCES "Eingang"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Importvorgang" ADD CONSTRAINT "Importvorgang_rueckgaengigVonId_fkey" FOREIGN KEY ("rueckgaengigVonId") REFERENCES "Importvorgang"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Spaltenzuordnung" ADD CONSTRAINT "Spaltenzuordnung_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Spaltenzuordnung" ADD CONSTRAINT "Spaltenzuordnung_hausverwaltungId_fkey" FOREIGN KEY ("hausverwaltungId") REFERENCES "Hausverwaltung"("id") ON DELETE CASCADE ON UPDATE CASCADE;

