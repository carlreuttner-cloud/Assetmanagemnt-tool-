-- CreateEnum
CREATE TYPE "EinspielRolle" AS ENUM ('BENUTZER', 'KI');

-- CreateEnum
CREATE TYPE "EinspielStatus" AS ENUM ('OFFEN', 'RUECKFRAGE', 'UEBERNOMMEN', 'ABGELEGT', 'VERWORFEN', 'FEHLER');

-- CreateEnum
CREATE TYPE "WertfassungStatus" AS ENUM ('AKTUELL', 'ABGELOEST', 'VERWORFEN');

-- AlterEnum
ALTER TYPE "EingangQuelle" ADD VALUE 'FENSTER';

-- AlterTable
ALTER TABLE "Eingang" ADD COLUMN     "einspielung" JSONB;

-- CreateTable
CREATE TABLE "Einspielsitzung" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "benutzerId" TEXT NOT NULL,
    "objektArt" TEXT,
    "objektId" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Einspielsitzung_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Einspielnachricht" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "sitzungId" TEXT NOT NULL,
    "rolle" "EinspielRolle" NOT NULL,
    "text" TEXT,
    "eingangId" TEXT,
    "dateiname" TEXT,
    "vorschlag" JSONB,
    "status" "EinspielStatus",
    "importvorgangId" TEXT,
    "kiFrageId" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Einspielnachricht_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Wertfassung" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "tabelle" TEXT NOT NULL,
    "datensatzId" TEXT NOT NULL,
    "feld" TEXT NOT NULL,
    "wert" TEXT,
    "stichtag" DATE,
    "dokumentId" TEXT,
    "fundstelle" TEXT,
    "zitat" TEXT,
    "importvorgangId" TEXT,
    "status" "WertfassungStatus" NOT NULL,
    "abgeloestAm" TIMESTAMP(3),
    "benutzerId" TEXT,
    "erfasstAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Wertfassung_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KiVerbrauch" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "tag" DATE NOT NULL,
    "zweck" TEXT NOT NULL,
    "anzahl" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "KiVerbrauch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Einspielsitzung_mandantId_benutzerId_geaendertAm_idx" ON "Einspielsitzung"("mandantId", "benutzerId", "geaendertAm");

-- CreateIndex
CREATE INDEX "Einspielsitzung_benutzerId_idx" ON "Einspielsitzung"("benutzerId");

-- CreateIndex
CREATE INDEX "Einspielnachricht_sitzungId_erstelltAm_idx" ON "Einspielnachricht"("sitzungId", "erstelltAm");

-- CreateIndex
CREATE INDEX "Einspielnachricht_mandantId_idx" ON "Einspielnachricht"("mandantId");

-- CreateIndex
CREATE INDEX "Einspielnachricht_eingangId_idx" ON "Einspielnachricht"("eingangId");

-- CreateIndex
CREATE INDEX "Einspielnachricht_importvorgangId_idx" ON "Einspielnachricht"("importvorgangId");

-- CreateIndex
CREATE INDEX "Einspielnachricht_kiFrageId_idx" ON "Einspielnachricht"("kiFrageId");

-- CreateIndex
CREATE INDEX "Wertfassung_mandantId_tabelle_datensatzId_feld_idx" ON "Wertfassung"("mandantId", "tabelle", "datensatzId", "feld");

-- CreateIndex
CREATE INDEX "Wertfassung_mandantId_status_idx" ON "Wertfassung"("mandantId", "status");

-- CreateIndex
CREATE INDEX "Wertfassung_dokumentId_idx" ON "Wertfassung"("dokumentId");

-- CreateIndex
CREATE INDEX "Wertfassung_importvorgangId_idx" ON "Wertfassung"("importvorgangId");

-- CreateIndex
CREATE UNIQUE INDEX "KiVerbrauch_mandantId_tag_zweck_key" ON "KiVerbrauch"("mandantId", "tag", "zweck");

-- AddForeignKey
ALTER TABLE "Einspielsitzung" ADD CONSTRAINT "Einspielsitzung_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Einspielsitzung" ADD CONSTRAINT "Einspielsitzung_benutzerId_fkey" FOREIGN KEY ("benutzerId") REFERENCES "Benutzer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Einspielnachricht" ADD CONSTRAINT "Einspielnachricht_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Einspielnachricht" ADD CONSTRAINT "Einspielnachricht_sitzungId_fkey" FOREIGN KEY ("sitzungId") REFERENCES "Einspielsitzung"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Einspielnachricht" ADD CONSTRAINT "Einspielnachricht_eingangId_fkey" FOREIGN KEY ("eingangId") REFERENCES "Eingang"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Einspielnachricht" ADD CONSTRAINT "Einspielnachricht_importvorgangId_fkey" FOREIGN KEY ("importvorgangId") REFERENCES "Importvorgang"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Einspielnachricht" ADD CONSTRAINT "Einspielnachricht_kiFrageId_fkey" FOREIGN KEY ("kiFrageId") REFERENCES "KiFrage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Wertfassung" ADD CONSTRAINT "Wertfassung_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Wertfassung" ADD CONSTRAINT "Wertfassung_dokumentId_fkey" FOREIGN KEY ("dokumentId") REFERENCES "Dokument"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Wertfassung" ADD CONSTRAINT "Wertfassung_importvorgangId_fkey" FOREIGN KEY ("importvorgangId") REFERENCES "Importvorgang"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KiVerbrauch" ADD CONSTRAINT "KiVerbrauch_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Neues Recht „Daten einspielen“: Gruppen, die bisher importieren dürfen (außer Hausverwaltungen), behalten den Zugang.
UPDATE "Benutzergruppe"
SET "bereiche" = "bereiche" || '{"einspielen":"schreiben"}'::jsonb
WHERE "bereiche"->>'import' = 'schreiben' AND ("vorlage" IS NULL OR "vorlage" <> 'HAUSVERWALTUNG') AND NOT ("bereiche" ? 'einspielen');
