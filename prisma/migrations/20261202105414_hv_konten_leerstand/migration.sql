-- CreateEnum
CREATE TYPE "LeerstandStatus" AS ENUM ('IN_RENOVIERUNG', 'FREIGEGEBEN', 'IN_VERMARKTUNG', 'MIETVERTRAG_UNTERSCHRIEBEN');

-- AlterTable
ALTER TABLE "Gesellschaft" ADD COLUMN     "zuflussJeQuartal" DECIMAL(14,2);

-- CreateTable
CREATE TABLE "Leerstandsmeldung" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "einheitId" TEXT NOT NULL,
    "gemeldetAm" DATE NOT NULL,
    "status" "LeerstandStatus" NOT NULL,
    "freigegebenAb" DATE,
    "einzugAb" DATE,
    "quelle" TEXT NOT NULL,
    "dokumentId" TEXT,
    "hvAusleseId" TEXT,
    "erfasstVonName" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Leerstandsmeldung_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HvKonto" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "hausId" TEXT NOT NULL,
    "bezeichnung" TEXT,
    "bank" TEXT,
    "iban" TEXT,
    "hausverwaltungId" TEXT,
    "aufgeloestAm" DATE,
    "notiz" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HvKonto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HvKontostand" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "hvKontoId" TEXT NOT NULL,
    "stichtag" DATE NOT NULL,
    "betrag" DECIMAL(14,2) NOT NULL,
    "mietrueckstaende" DECIMAL(14,2),
    "kautionen" DECIMAL(14,2),
    "quelle" TEXT NOT NULL,
    "dokumentId" TEXT,
    "seite" INTEGER,
    "hvAusleseId" TEXT,
    "erfasstVonName" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HvKontostand_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HvUeberweisung" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "hvKontoId" TEXT NOT NULL,
    "gesellschaftId" TEXT NOT NULL,
    "datum" DATE NOT NULL,
    "betrag" DECIMAL(14,2) NOT NULL,
    "verwendungszweck" TEXT,
    "quelle" TEXT NOT NULL,
    "dokumentId" TEXT,
    "seite" INTEGER,
    "hvAusleseId" TEXT,
    "erfasstVonName" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HvUeberweisung_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HvBerichtAuslese" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "dokumentId" TEXT,
    "eingangId" TEXT,
    "hausId" TEXT,
    "benutzerId" TEXT,
    "modell" TEXT NOT NULL,
    "status" "KiAnalyseStatus" NOT NULL,
    "ergebnis" JSONB,
    "fehler" TEXT,
    "tokensEingabe" INTEGER,
    "tokensAusgabe" INTEGER,
    "uebernommenAm" TIMESTAMP(3),
    "uebernommenVon" TEXT,
    "verworfenAm" TIMESTAMP(3),
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HvBerichtAuslese_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Leerstandsmeldung_mandantId_einheitId_idx" ON "Leerstandsmeldung"("mandantId", "einheitId");

-- CreateIndex
CREATE INDEX "HvKonto_mandantId_hausId_idx" ON "HvKonto"("mandantId", "hausId");

-- CreateIndex
CREATE INDEX "HvKontostand_mandantId_hvKontoId_stichtag_idx" ON "HvKontostand"("mandantId", "hvKontoId", "stichtag");

-- CreateIndex
CREATE INDEX "HvUeberweisung_mandantId_gesellschaftId_datum_idx" ON "HvUeberweisung"("mandantId", "gesellschaftId", "datum");

-- CreateIndex
CREATE INDEX "HvUeberweisung_hvKontoId_idx" ON "HvUeberweisung"("hvKontoId");

-- CreateIndex
CREATE INDEX "HvBerichtAuslese_mandantId_hausId_idx" ON "HvBerichtAuslese"("mandantId", "hausId");

-- CreateIndex
CREATE INDEX "HvBerichtAuslese_dokumentId_idx" ON "HvBerichtAuslese"("dokumentId");

-- CreateIndex
CREATE INDEX "HvBerichtAuslese_eingangId_idx" ON "HvBerichtAuslese"("eingangId");

-- AddForeignKey
ALTER TABLE "Leerstandsmeldung" ADD CONSTRAINT "Leerstandsmeldung_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Leerstandsmeldung" ADD CONSTRAINT "Leerstandsmeldung_einheitId_fkey" FOREIGN KEY ("einheitId") REFERENCES "Einheit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Leerstandsmeldung" ADD CONSTRAINT "Leerstandsmeldung_dokumentId_fkey" FOREIGN KEY ("dokumentId") REFERENCES "Dokument"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Leerstandsmeldung" ADD CONSTRAINT "Leerstandsmeldung_hvAusleseId_fkey" FOREIGN KEY ("hvAusleseId") REFERENCES "HvBerichtAuslese"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HvKonto" ADD CONSTRAINT "HvKonto_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HvKonto" ADD CONSTRAINT "HvKonto_hausId_fkey" FOREIGN KEY ("hausId") REFERENCES "Haus"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HvKonto" ADD CONSTRAINT "HvKonto_hausverwaltungId_fkey" FOREIGN KEY ("hausverwaltungId") REFERENCES "Hausverwaltung"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HvKontostand" ADD CONSTRAINT "HvKontostand_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HvKontostand" ADD CONSTRAINT "HvKontostand_hvKontoId_fkey" FOREIGN KEY ("hvKontoId") REFERENCES "HvKonto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HvKontostand" ADD CONSTRAINT "HvKontostand_dokumentId_fkey" FOREIGN KEY ("dokumentId") REFERENCES "Dokument"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HvKontostand" ADD CONSTRAINT "HvKontostand_hvAusleseId_fkey" FOREIGN KEY ("hvAusleseId") REFERENCES "HvBerichtAuslese"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HvUeberweisung" ADD CONSTRAINT "HvUeberweisung_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HvUeberweisung" ADD CONSTRAINT "HvUeberweisung_hvKontoId_fkey" FOREIGN KEY ("hvKontoId") REFERENCES "HvKonto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HvUeberweisung" ADD CONSTRAINT "HvUeberweisung_gesellschaftId_fkey" FOREIGN KEY ("gesellschaftId") REFERENCES "Gesellschaft"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HvUeberweisung" ADD CONSTRAINT "HvUeberweisung_dokumentId_fkey" FOREIGN KEY ("dokumentId") REFERENCES "Dokument"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HvUeberweisung" ADD CONSTRAINT "HvUeberweisung_hvAusleseId_fkey" FOREIGN KEY ("hvAusleseId") REFERENCES "HvBerichtAuslese"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HvBerichtAuslese" ADD CONSTRAINT "HvBerichtAuslese_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HvBerichtAuslese" ADD CONSTRAINT "HvBerichtAuslese_dokumentId_fkey" FOREIGN KEY ("dokumentId") REFERENCES "Dokument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HvBerichtAuslese" ADD CONSTRAINT "HvBerichtAuslese_eingangId_fkey" FOREIGN KEY ("eingangId") REFERENCES "Eingang"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HvBerichtAuslese" ADD CONSTRAINT "HvBerichtAuslese_hausId_fkey" FOREIGN KEY ("hausId") REFERENCES "Haus"("id") ON DELETE CASCADE ON UPDATE CASCADE;
