-- CreateEnum
CREATE TYPE "TransaktionsArt" AS ENUM ('VERKAUF', 'FINANZIERUNG', 'SONSTIGES');

-- CreateEnum
CREATE TYPE "TransaktionsfrageStatus" AS ENUM ('OFFEN', 'ENTWURF', 'BEANTWORTET', 'ABGELEHNT');

-- CreateTable
CREATE TABLE "Transaktionsraum" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "art" "TransaktionsArt" NOT NULL,
    "gegenpartei" TEXT NOT NULL,
    "gesellschaftId" TEXT,
    "hausId" TEXT,
    "schluesselHash" TEXT NOT NULL,
    "schluesselEnde" TEXT NOT NULL,
    "gueltigBis" TIMESTAMP(3) NOT NULL,
    "widerrufenAm" TIMESTAMP(3),
    "fragenErlaubt" BOOLEAN NOT NULL DEFAULT true,
    "zuletztGenutzt" TIMESTAMP(3),
    "erstelltVon" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Transaktionsraum_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TransaktionsraumDokument" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "raumId" TEXT NOT NULL,
    "dokumentId" TEXT NOT NULL,
    "freigegebenAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "freigegebenVon" TEXT,

    CONSTRAINT "TransaktionsraumDokument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Transaktionsfrage" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "raumId" TEXT NOT NULL,
    "frage" TEXT NOT NULL,
    "gestelltVon" TEXT NOT NULL,
    "gestelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "TransaktionsfrageStatus" NOT NULL DEFAULT 'OFFEN',
    "kiEntwurf" JSONB,
    "kiModell" TEXT,
    "kiFehler" TEXT,
    "antwort" TEXT,
    "fundstellen" JSONB,
    "beantwortetVon" TEXT,
    "beantwortetAm" TIMESTAMP(3),

    CONSTRAINT "Transaktionsfrage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Transaktionsereignis" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "raumId" TEXT NOT NULL,
    "art" TEXT NOT NULL,
    "wer" TEXT NOT NULL,
    "dokumentId" TEXT,
    "frageId" TEXT,
    "detail" TEXT,
    "zeitpunkt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Transaktionsereignis_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Transaktionsraum_schluesselHash_key" ON "Transaktionsraum"("schluesselHash");

-- CreateIndex
CREATE INDEX "Transaktionsraum_mandantId_idx" ON "Transaktionsraum"("mandantId");

-- CreateIndex
CREATE INDEX "TransaktionsraumDokument_mandantId_idx" ON "TransaktionsraumDokument"("mandantId");

-- CreateIndex
CREATE UNIQUE INDEX "TransaktionsraumDokument_raumId_dokumentId_key" ON "TransaktionsraumDokument"("raumId", "dokumentId");

-- CreateIndex
CREATE INDEX "Transaktionsfrage_mandantId_idx" ON "Transaktionsfrage"("mandantId");

-- CreateIndex
CREATE INDEX "Transaktionsfrage_raumId_idx" ON "Transaktionsfrage"("raumId");

-- CreateIndex
CREATE INDEX "Transaktionsereignis_mandantId_idx" ON "Transaktionsereignis"("mandantId");

-- CreateIndex
CREATE INDEX "Transaktionsereignis_raumId_zeitpunkt_idx" ON "Transaktionsereignis"("raumId", "zeitpunkt");

-- AddForeignKey
ALTER TABLE "Transaktionsraum" ADD CONSTRAINT "Transaktionsraum_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaktionsraum" ADD CONSTRAINT "Transaktionsraum_gesellschaftId_fkey" FOREIGN KEY ("gesellschaftId") REFERENCES "Gesellschaft"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaktionsraum" ADD CONSTRAINT "Transaktionsraum_hausId_fkey" FOREIGN KEY ("hausId") REFERENCES "Haus"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransaktionsraumDokument" ADD CONSTRAINT "TransaktionsraumDokument_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransaktionsraumDokument" ADD CONSTRAINT "TransaktionsraumDokument_raumId_fkey" FOREIGN KEY ("raumId") REFERENCES "Transaktionsraum"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransaktionsraumDokument" ADD CONSTRAINT "TransaktionsraumDokument_dokumentId_fkey" FOREIGN KEY ("dokumentId") REFERENCES "Dokument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaktionsfrage" ADD CONSTRAINT "Transaktionsfrage_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaktionsfrage" ADD CONSTRAINT "Transaktionsfrage_raumId_fkey" FOREIGN KEY ("raumId") REFERENCES "Transaktionsraum"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaktionsereignis" ADD CONSTRAINT "Transaktionsereignis_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaktionsereignis" ADD CONSTRAINT "Transaktionsereignis_raumId_fkey" FOREIGN KEY ("raumId") REFERENCES "Transaktionsraum"("id") ON DELETE CASCADE ON UPDATE CASCADE;
