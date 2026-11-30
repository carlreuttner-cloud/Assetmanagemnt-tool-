-- AlterTable
ALTER TABLE "Dokument" ADD COLUMN     "archiviertAm" TIMESTAMP(3),
ADD COLUMN     "archiviertVon" TEXT,
ADD COLUMN     "aufbewahrenBis" DATE;

-- CreateTable
CREATE TABLE "Archivpruefung" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "zeitpunkt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "benutzer" TEXT NOT NULL,
    "anzahl" INTEGER NOT NULL,
    "abweichend" JSONB NOT NULL,
    "dauerMs" INTEGER NOT NULL,

    CONSTRAINT "Archivpruefung_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Archivpruefung_mandantId_zeitpunkt_idx" ON "Archivpruefung"("mandantId", "zeitpunkt");

-- AddForeignKey
ALTER TABLE "Archivpruefung" ADD CONSTRAINT "Archivpruefung_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
