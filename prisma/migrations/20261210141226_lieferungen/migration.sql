-- CreateEnum
CREATE TYPE "LieferArt" AS ENUM ('MIETERLISTE', 'HV_BERICHT', 'KONTOAUSZUG_HV');

-- CreateTable
CREATE TABLE "Liefererwartung" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "hausverwaltungId" TEXT NOT NULL,
    "hausId" TEXT NOT NULL,
    "art" "LieferArt" NOT NULL,
    "noetig" BOOLEAN NOT NULL DEFAULT true,
    "geaendertVon" TEXT,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Liefererwartung_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Liefererwartung_mandantId_idx" ON "Liefererwartung"("mandantId");

-- CreateIndex
CREATE INDEX "Liefererwartung_hausId_idx" ON "Liefererwartung"("hausId");

-- CreateIndex
CREATE UNIQUE INDEX "Liefererwartung_hausverwaltungId_hausId_art_key" ON "Liefererwartung"("hausverwaltungId", "hausId", "art");

-- AddForeignKey
ALTER TABLE "Liefererwartung" ADD CONSTRAINT "Liefererwartung_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Liefererwartung" ADD CONSTRAINT "Liefererwartung_hausverwaltungId_fkey" FOREIGN KEY ("hausverwaltungId") REFERENCES "Hausverwaltung"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Liefererwartung" ADD CONSTRAINT "Liefererwartung_hausId_fkey" FOREIGN KEY ("hausId") REFERENCES "Haus"("id") ON DELETE CASCADE ON UPDATE CASCADE;

