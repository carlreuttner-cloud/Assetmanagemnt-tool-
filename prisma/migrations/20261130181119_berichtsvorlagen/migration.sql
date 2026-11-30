-- CreateEnum
CREATE TYPE "VorlagenFormat" AS ENUM ('PDF', 'DOCX', 'XLSX');

-- CreateEnum
CREATE TYPE "VorlagenStatus" AS ENUM ('NEU', 'ZUORDNUNG_OFFEN', 'AKTIV', 'ARCHIVIERT');

-- AlterTable
ALTER TABLE "Bericht" ADD COLUMN     "vorlageId" TEXT;

-- CreateTable
CREATE TABLE "Berichtsvorlage" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "berichtArt" "BerichtArt" NOT NULL,
    "gesellschaftId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "vorgaengerId" TEXT,
    "format" "VorlagenFormat" NOT NULL,
    "dateiname" TEXT NOT NULL,
    "speicherPfad" TEXT NOT NULL,
    "groesse" INTEGER NOT NULL,
    "status" "VorlagenStatus" NOT NULL DEFAULT 'NEU',
    "struktur" JSONB,
    "zuordnungen" JSONB,
    "analyseModell" TEXT,
    "analysiertAm" TIMESTAMP(3),
    "erstelltVonId" TEXT NOT NULL,
    "erstelltVonName" TEXT NOT NULL,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "bestaetigtVonName" TEXT,
    "bestaetigtAm" TIMESTAMP(3),
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Berichtsvorlage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Berichtsvorlage_mandantId_name_idx" ON "Berichtsvorlage"("mandantId", "name");

-- CreateIndex
CREATE INDEX "Berichtsvorlage_gesellschaftId_idx" ON "Berichtsvorlage"("gesellschaftId");

-- AddForeignKey
ALTER TABLE "Bericht" ADD CONSTRAINT "Bericht_vorlageId_fkey" FOREIGN KEY ("vorlageId") REFERENCES "Berichtsvorlage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Berichtsvorlage" ADD CONSTRAINT "Berichtsvorlage_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Berichtsvorlage" ADD CONSTRAINT "Berichtsvorlage_gesellschaftId_fkey" FOREIGN KEY ("gesellschaftId") REFERENCES "Gesellschaft"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Berichtsvorlage" ADD CONSTRAINT "Berichtsvorlage_vorgaengerId_fkey" FOREIGN KEY ("vorgaengerId") REFERENCES "Berichtsvorlage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
