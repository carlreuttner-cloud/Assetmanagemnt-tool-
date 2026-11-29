-- CreateEnum
CREATE TYPE "VertragsArt" AS ENUM ('MIETVERTRAG', 'KREDITVERTRAG');

-- CreateTable
CREATE TABLE "Vertragsauslese" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "dokumentId" TEXT NOT NULL,
    "art" "VertragsArt" NOT NULL,
    "mietverhaeltnisId" TEXT,
    "kreditId" TEXT,
    "benutzerId" TEXT,
    "modell" TEXT NOT NULL,
    "status" "KiAnalyseStatus" NOT NULL,
    "ergebnis" JSONB,
    "fehler" TEXT,
    "tokensEingabe" INTEGER,
    "tokensAusgabe" INTEGER,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Vertragsauslese_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Vertragsangabe" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "mietverhaeltnisId" TEXT,
    "kreditId" TEXT,
    "feld" TEXT NOT NULL,
    "wert" TEXT NOT NULL,
    "dokumentId" TEXT,
    "seite" INTEGER,
    "zitat" TEXT,
    "ausleseId" TEXT,
    "bestaetigtVonId" TEXT,
    "bestaetigtAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Vertragsangabe_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Vertragsauslese_mandantId_idx" ON "Vertragsauslese"("mandantId");

-- CreateIndex
CREATE INDEX "Vertragsauslese_dokumentId_idx" ON "Vertragsauslese"("dokumentId");

-- CreateIndex
CREATE INDEX "Vertragsauslese_mietverhaeltnisId_idx" ON "Vertragsauslese"("mietverhaeltnisId");

-- CreateIndex
CREATE INDEX "Vertragsauslese_kreditId_idx" ON "Vertragsauslese"("kreditId");

-- CreateIndex
CREATE INDEX "Vertragsangabe_mandantId_idx" ON "Vertragsangabe"("mandantId");

-- CreateIndex
CREATE UNIQUE INDEX "Vertragsangabe_mietverhaeltnisId_feld_key" ON "Vertragsangabe"("mietverhaeltnisId", "feld");

-- CreateIndex
CREATE UNIQUE INDEX "Vertragsangabe_kreditId_feld_key" ON "Vertragsangabe"("kreditId", "feld");

-- AddForeignKey
ALTER TABLE "Vertragsauslese" ADD CONSTRAINT "Vertragsauslese_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vertragsauslese" ADD CONSTRAINT "Vertragsauslese_dokumentId_fkey" FOREIGN KEY ("dokumentId") REFERENCES "Dokument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vertragsauslese" ADD CONSTRAINT "Vertragsauslese_mietverhaeltnisId_fkey" FOREIGN KEY ("mietverhaeltnisId") REFERENCES "Mietverhaeltnis"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vertragsauslese" ADD CONSTRAINT "Vertragsauslese_kreditId_fkey" FOREIGN KEY ("kreditId") REFERENCES "Kredit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vertragsauslese" ADD CONSTRAINT "Vertragsauslese_benutzerId_fkey" FOREIGN KEY ("benutzerId") REFERENCES "Benutzer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vertragsangabe" ADD CONSTRAINT "Vertragsangabe_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vertragsangabe" ADD CONSTRAINT "Vertragsangabe_mietverhaeltnisId_fkey" FOREIGN KEY ("mietverhaeltnisId") REFERENCES "Mietverhaeltnis"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vertragsangabe" ADD CONSTRAINT "Vertragsangabe_kreditId_fkey" FOREIGN KEY ("kreditId") REFERENCES "Kredit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vertragsangabe" ADD CONSTRAINT "Vertragsangabe_dokumentId_fkey" FOREIGN KEY ("dokumentId") REFERENCES "Dokument"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vertragsangabe" ADD CONSTRAINT "Vertragsangabe_ausleseId_fkey" FOREIGN KEY ("ausleseId") REFERENCES "Vertragsauslese"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vertragsangabe" ADD CONSTRAINT "Vertragsangabe_bestaetigtVonId_fkey" FOREIGN KEY ("bestaetigtVonId") REFERENCES "Benutzer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
