-- CreateEnum
CREATE TYPE "MarktArt" AS ENUM ('MIETE_WOHNEN', 'MIETE_GEWERBE', 'RENDITE', 'ZINS');

-- CreateTable
CREATE TABLE "Marktdatum" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "art" "MarktArt" NOT NULL,
    "hausId" TEXT,
    "ort" TEXT,
    "wert" DECIMAL(12,4) NOT NULL,
    "stichtag" DATE NOT NULL,
    "quelle" TEXT NOT NULL,
    "zinsbindungJahre" INTEGER,
    "notiz" TEXT,
    "erstelltVon" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Marktdatum_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Marktdatum_mandantId_idx" ON "Marktdatum"("mandantId");

-- CreateIndex
CREATE INDEX "Marktdatum_hausId_idx" ON "Marktdatum"("hausId");

-- AddForeignKey
ALTER TABLE "Marktdatum" ADD CONSTRAINT "Marktdatum_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Marktdatum" ADD CONSTRAINT "Marktdatum_hausId_fkey" FOREIGN KEY ("hausId") REFERENCES "Haus"("id") ON DELETE CASCADE ON UPDATE CASCADE;
