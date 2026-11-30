-- AlterTable
ALTER TABLE "Wertquelle" ADD COLUMN     "dokumentId" TEXT,
ADD COLUMN     "quelleText" TEXT;

-- CreateTable
CREATE TABLE "Zahlauslese" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "dokumentId" TEXT NOT NULL,
    "feld" TEXT NOT NULL,
    "hausId" TEXT,
    "kreditId" TEXT,
    "einheitId" TEXT,
    "benutzerId" TEXT,
    "modell" TEXT NOT NULL,
    "status" "KiAnalyseStatus" NOT NULL,
    "ergebnis" JSONB,
    "fehler" TEXT,
    "tokensEingabe" INTEGER,
    "tokensAusgabe" INTEGER,
    "uebernommenAm" TIMESTAMP(3),
    "uebernommenVon" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Zahlauslese_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Zahlauslese_mandantId_feld_idx" ON "Zahlauslese"("mandantId", "feld");

-- CreateIndex
CREATE INDEX "Zahlauslese_dokumentId_idx" ON "Zahlauslese"("dokumentId");

-- AddForeignKey
ALTER TABLE "Zahlauslese" ADD CONSTRAINT "Zahlauslese_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Zahlauslese" ADD CONSTRAINT "Zahlauslese_dokumentId_fkey" FOREIGN KEY ("dokumentId") REFERENCES "Dokument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Zahlauslese" ADD CONSTRAINT "Zahlauslese_hausId_fkey" FOREIGN KEY ("hausId") REFERENCES "Haus"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Zahlauslese" ADD CONSTRAINT "Zahlauslese_kreditId_fkey" FOREIGN KEY ("kreditId") REFERENCES "Kredit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Zahlauslese" ADD CONSTRAINT "Zahlauslese_einheitId_fkey" FOREIGN KEY ("einheitId") REFERENCES "Einheit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
