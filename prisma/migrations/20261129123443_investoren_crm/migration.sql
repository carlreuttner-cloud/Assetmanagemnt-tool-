-- CreateEnum
CREATE TYPE "InvestorArt" AS ENUM ('PERSON', 'UNTERNEHMEN');

-- CreateEnum
CREATE TYPE "KontaktArt" AS ENUM ('GESPRAECH', 'TELEFON', 'EMAIL', 'TERMIN', 'SONSTIGES');

-- AlterTable
ALTER TABLE "Gesellschafter" ADD COLUMN     "investorId" TEXT;

-- CreateTable
CREATE TABLE "Investor" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "art" "InvestorArt" NOT NULL DEFAULT 'PERSON',
    "strasse" TEXT,
    "plz" TEXT,
    "ort" TEXT,
    "land" TEXT,
    "email" TEXT,
    "telefon" TEXT,
    "notiz" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Investor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ansprechpartner" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "investorId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "funktion" TEXT,
    "email" TEXT,
    "telefon" TEXT,
    "hauptkontakt" BOOLEAN NOT NULL DEFAULT false,
    "berichtsempfaenger" BOOLEAN NOT NULL DEFAULT false,
    "notiz" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Ansprechpartner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Investorkontakt" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "investorId" TEXT NOT NULL,
    "datum" DATE NOT NULL,
    "art" "KontaktArt" NOT NULL,
    "betreff" TEXT NOT NULL,
    "text" TEXT,
    "wiedervorlageAm" DATE,
    "erledigtAm" TIMESTAMP(3),
    "benutzerName" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Investorkontakt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Investor_mandantId_idx" ON "Investor"("mandantId");

-- CreateIndex
CREATE INDEX "Ansprechpartner_mandantId_idx" ON "Ansprechpartner"("mandantId");

-- CreateIndex
CREATE INDEX "Ansprechpartner_investorId_idx" ON "Ansprechpartner"("investorId");

-- CreateIndex
CREATE INDEX "Investorkontakt_mandantId_idx" ON "Investorkontakt"("mandantId");

-- CreateIndex
CREATE INDEX "Investorkontakt_investorId_idx" ON "Investorkontakt"("investorId");

-- AddForeignKey
ALTER TABLE "Gesellschafter" ADD CONSTRAINT "Gesellschafter_investorId_fkey" FOREIGN KEY ("investorId") REFERENCES "Investor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Investor" ADD CONSTRAINT "Investor_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ansprechpartner" ADD CONSTRAINT "Ansprechpartner_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ansprechpartner" ADD CONSTRAINT "Ansprechpartner_investorId_fkey" FOREIGN KEY ("investorId") REFERENCES "Investor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Investorkontakt" ADD CONSTRAINT "Investorkontakt_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Investorkontakt" ADD CONSTRAINT "Investorkontakt_investorId_fkey" FOREIGN KEY ("investorId") REFERENCES "Investor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
