-- CreateEnum
CREATE TYPE "VersicherungArt" AS ENUM ('WOHNGEBAEUDE', 'GEWERBE_INHALT', 'HAFTPFLICHT', 'ELEMENTAR', 'GLAS', 'MIETAUSFALL', 'TERROR', 'BAULEISTUNG', 'SONSTIGE');

-- CreateEnum
CREATE TYPE "VersicherungZahlweise" AS ENUM ('JAEHRLICH', 'HALBJAEHRLICH', 'VIERTELJAEHRLICH', 'MONATLICH');

-- AlterEnum
ALTER TYPE "DokumentAutomatik" ADD VALUE 'VERSICHERUNG';

-- AlterEnum
ALTER TYPE "VertragsArt" ADD VALUE 'VERSICHERUNG';

-- AlterTable
ALTER TABLE "Dokument" ADD COLUMN     "versicherungId" TEXT;

-- AlterTable
ALTER TABLE "Haus" ADD COLUMN     "wiederaufbauwert" DECIMAL(14,2);

-- AlterTable
ALTER TABLE "Mandant" ADD COLUMN     "versicherungVorlaufAblaufTage" INTEGER NOT NULL DEFAULT 90,
ADD COLUMN     "versicherungVorlaufKuendigungTage" INTEGER NOT NULL DEFAULT 30;

-- AlterTable
ALTER TABLE "Vertragsangabe" ADD COLUMN     "versicherungId" TEXT;

-- AlterTable
ALTER TABLE "Vertragsauslese" ADD COLUMN     "versicherungId" TEXT;

-- CreateTable
CREATE TABLE "Versicherung" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "gesellschaftId" TEXT NOT NULL,
    "hausId" TEXT,
    "art" "VersicherungArt" NOT NULL,
    "bezeichnung" TEXT,
    "versicherer" TEXT NOT NULL,
    "makler" TEXT,
    "policennummer" TEXT,
    "versicherungsnehmer" TEXT,
    "beginn" DATE,
    "ablauf" DATE,
    "kuendigungsfristMonate" INTEGER,
    "automatischeVerlaengerung" BOOLEAN,
    "verlaengerungMonate" INTEGER NOT NULL DEFAULT 12,
    "kuendigenZum" DATE,
    "gekuendigtZum" DATE,
    "versicherungssumme" DECIMAL(14,2),
    "wert1914" DECIMAL(14,2),
    "anpassungsfaktor" DECIMAL(9,4),
    "selbstbehalt" DECIMAL(14,2),
    "jahrespraemie" DECIMAL(14,2),
    "zahlweise" "VersicherungZahlweise",
    "feuer" BOOLEAN,
    "leitungswasser" BOOLEAN,
    "sturmHagel" BOOLEAN,
    "elementar" BOOLEAN,
    "mietausfall" BOOLEAN,
    "mietausfallMonate" INTEGER,
    "quelle" TEXT,
    "stand" DATE,
    "notiz" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Versicherung_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VersicherungKredit" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "versicherungId" TEXT NOT NULL,
    "kreditId" TEXT NOT NULL,
    "sicherungsschein" BOOLEAN NOT NULL DEFAULT false,
    "sicherungsscheinDatum" DATE,
    "nachweisAnBankAm" DATE,

    CONSTRAINT "VersicherungKredit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Versicherungsauflage" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "kreditId" TEXT NOT NULL,
    "art" "VersicherungArt" NOT NULL,
    "sicherungsscheinErforderlich" BOOLEAN NOT NULL DEFAULT true,
    "nachweisErsterTermin" DATE,
    "nachweisIntervallMonate" INTEGER,
    "quelle" TEXT,
    "notiz" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Versicherungsauflage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Versicherung_mandantId_idx" ON "Versicherung"("mandantId");

-- CreateIndex
CREATE INDEX "Versicherung_gesellschaftId_idx" ON "Versicherung"("gesellschaftId");

-- CreateIndex
CREATE INDEX "Versicherung_hausId_idx" ON "Versicherung"("hausId");

-- CreateIndex
CREATE INDEX "VersicherungKredit_mandantId_idx" ON "VersicherungKredit"("mandantId");

-- CreateIndex
CREATE INDEX "VersicherungKredit_kreditId_idx" ON "VersicherungKredit"("kreditId");

-- CreateIndex
CREATE UNIQUE INDEX "VersicherungKredit_versicherungId_kreditId_key" ON "VersicherungKredit"("versicherungId", "kreditId");

-- CreateIndex
CREATE INDEX "Versicherungsauflage_mandantId_idx" ON "Versicherungsauflage"("mandantId");

-- CreateIndex
CREATE UNIQUE INDEX "Versicherungsauflage_kreditId_art_key" ON "Versicherungsauflage"("kreditId", "art");

-- CreateIndex
CREATE UNIQUE INDEX "Vertragsangabe_versicherungId_feld_key" ON "Vertragsangabe"("versicherungId", "feld");

-- CreateIndex
CREATE INDEX "Vertragsauslese_versicherungId_idx" ON "Vertragsauslese"("versicherungId");

-- AddForeignKey
ALTER TABLE "Dokument" ADD CONSTRAINT "Dokument_versicherungId_fkey" FOREIGN KEY ("versicherungId") REFERENCES "Versicherung"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vertragsauslese" ADD CONSTRAINT "Vertragsauslese_versicherungId_fkey" FOREIGN KEY ("versicherungId") REFERENCES "Versicherung"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vertragsangabe" ADD CONSTRAINT "Vertragsangabe_versicherungId_fkey" FOREIGN KEY ("versicherungId") REFERENCES "Versicherung"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Versicherung" ADD CONSTRAINT "Versicherung_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Versicherung" ADD CONSTRAINT "Versicherung_gesellschaftId_fkey" FOREIGN KEY ("gesellschaftId") REFERENCES "Gesellschaft"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Versicherung" ADD CONSTRAINT "Versicherung_hausId_fkey" FOREIGN KEY ("hausId") REFERENCES "Haus"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VersicherungKredit" ADD CONSTRAINT "VersicherungKredit_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VersicherungKredit" ADD CONSTRAINT "VersicherungKredit_versicherungId_fkey" FOREIGN KEY ("versicherungId") REFERENCES "Versicherung"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VersicherungKredit" ADD CONSTRAINT "VersicherungKredit_kreditId_fkey" FOREIGN KEY ("kreditId") REFERENCES "Kredit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Versicherungsauflage" ADD CONSTRAINT "Versicherungsauflage_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Versicherungsauflage" ADD CONSTRAINT "Versicherungsauflage_kreditId_fkey" FOREIGN KEY ("kreditId") REFERENCES "Kredit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

