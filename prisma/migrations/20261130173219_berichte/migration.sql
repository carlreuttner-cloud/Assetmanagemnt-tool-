-- CreateEnum
CREATE TYPE "BerichtArt" AS ENUM ('BANKBERICHT', 'PRUEFUNGSUNTERLAGEN', 'JAHRESABSCHLUSS', 'INVESTORENBERICHT');

-- CreateTable
CREATE TABLE "Bericht" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "art" "BerichtArt" NOT NULL,
    "gesellschaftId" TEXT,
    "kreditId" TEXT,
    "geschaeftsjahr" INTEGER,
    "stichtag" DATE NOT NULL,
    "titel" TEXT NOT NULL,
    "status" "BerichtStatus" NOT NULL DEFAULT 'ENTWURF',
    "inhalt" JSONB NOT NULL,
    "erstelltVonId" TEXT NOT NULL,
    "erstelltVonName" TEXT NOT NULL,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "freigegebenVonId" TEXT,
    "freigegebenVonName" TEXT,
    "freigegebenAm" TIMESTAMP(3),
    "verworfenGrund" TEXT,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Bericht_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Bericht_mandantId_erstelltAm_idx" ON "Bericht"("mandantId", "erstelltAm");

-- CreateIndex
CREATE INDEX "Bericht_gesellschaftId_idx" ON "Bericht"("gesellschaftId");

-- AddForeignKey
ALTER TABLE "Bericht" ADD CONSTRAINT "Bericht_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bericht" ADD CONSTRAINT "Bericht_gesellschaftId_fkey" FOREIGN KEY ("gesellschaftId") REFERENCES "Gesellschaft"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bericht" ADD CONSTRAINT "Bericht_kreditId_fkey" FOREIGN KEY ("kreditId") REFERENCES "Kredit"("id") ON DELETE SET NULL ON UPDATE CASCADE;
