-- CreateEnum
CREATE TYPE "AufgabeStatus" AS ENUM ('OFFEN', 'ERLEDIGT');

-- CreateEnum
CREATE TYPE "AufgabeQuelle" AS ENUM ('FRIST', 'WARNUNG', 'MANUELL');

-- CreateTable
CREATE TABLE "Aufgabe" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "titel" TEXT NOT NULL,
    "beschreibung" TEXT,
    "faelligAm" DATE,
    "status" "AufgabeStatus" NOT NULL DEFAULT 'OFFEN',
    "quelle" "AufgabeQuelle" NOT NULL DEFAULT 'MANUELL',
    "schluessel" TEXT,
    "href" TEXT,
    "grundlage" TEXT,
    "gesellschaftId" TEXT,
    "hausId" TEXT,
    "zustaendigId" TEXT,
    "erstelltVon" TEXT NOT NULL,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "erledigtAm" TIMESTAMP(3),
    "erledigtVon" TEXT,

    CONSTRAINT "Aufgabe_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Aufgabe_mandantId_status_idx" ON "Aufgabe"("mandantId", "status");

-- CreateIndex
CREATE INDEX "Aufgabe_mandantId_schluessel_idx" ON "Aufgabe"("mandantId", "schluessel");

-- AddForeignKey
ALTER TABLE "Aufgabe" ADD CONSTRAINT "Aufgabe_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Aufgabe" ADD CONSTRAINT "Aufgabe_gesellschaftId_fkey" FOREIGN KEY ("gesellschaftId") REFERENCES "Gesellschaft"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Aufgabe" ADD CONSTRAINT "Aufgabe_hausId_fkey" FOREIGN KEY ("hausId") REFERENCES "Haus"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Aufgabe" ADD CONSTRAINT "Aufgabe_zustaendigId_fkey" FOREIGN KEY ("zustaendigId") REFERENCES "Benutzer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
