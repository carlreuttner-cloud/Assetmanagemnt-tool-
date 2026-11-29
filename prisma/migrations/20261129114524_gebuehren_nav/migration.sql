-- CreateEnum
CREATE TYPE "GebuehrArt" AS ENUM ('VERWALTUNG', 'PROMOTE');

-- CreateEnum
CREATE TYPE "GebuehrBemessung" AS ENUM ('VERKEHRSWERT', 'NAV', 'EINGEZAHLTES_KAPITAL', 'SOLLMIETE_JAHR', 'FESTBETRAG', 'WATERFALL_GEWINN');

-- CreateTable
CREATE TABLE "Gebuehrenregel" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "gesellschaftId" TEXT NOT NULL,
    "bezeichnung" TEXT NOT NULL,
    "art" "GebuehrArt" NOT NULL,
    "bemessung" "GebuehrBemessung" NOT NULL,
    "satzProzent" DECIMAL(9,6),
    "festbetragJahr" DECIMAL(14,2),
    "gueltigAb" DATE NOT NULL,
    "gueltigBis" DATE,
    "abrechnung" "Zahlweise" NOT NULL DEFAULT 'QUARTALSWEISE',
    "empfaenger" TEXT,
    "quelle" TEXT NOT NULL,
    "notiz" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Gebuehrenregel_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Gebuehrenregel_mandantId_idx" ON "Gebuehrenregel"("mandantId");

-- CreateIndex
CREATE INDEX "Gebuehrenregel_gesellschaftId_idx" ON "Gebuehrenregel"("gesellschaftId");

-- AddForeignKey
ALTER TABLE "Gebuehrenregel" ADD CONSTRAINT "Gebuehrenregel_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Gebuehrenregel" ADD CONSTRAINT "Gebuehrenregel_gesellschaftId_fkey" FOREIGN KEY ("gesellschaftId") REFERENCES "Gesellschaft"("id") ON DELETE CASCADE ON UPDATE CASCADE;
