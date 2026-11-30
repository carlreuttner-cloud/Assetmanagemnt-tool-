-- AlterEnum
ALTER TYPE "VertragsArt" ADD VALUE 'GUTACHTEN';

-- AlterTable
ALTER TABLE "Vertragsangabe" ADD COLUMN     "gutachtenId" TEXT;

-- AlterTable
ALTER TABLE "Vertragsauslese" ADD COLUMN     "gutachtenId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Vertragsangabe_gutachtenId_feld_key" ON "Vertragsangabe"("gutachtenId", "feld");

-- CreateIndex
CREATE INDEX "Vertragsauslese_gutachtenId_idx" ON "Vertragsauslese"("gutachtenId");

-- AddForeignKey
ALTER TABLE "Vertragsauslese" ADD CONSTRAINT "Vertragsauslese_gutachtenId_fkey" FOREIGN KEY ("gutachtenId") REFERENCES "Gutachten"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vertragsangabe" ADD CONSTRAINT "Vertragsangabe_gutachtenId_fkey" FOREIGN KEY ("gutachtenId") REFERENCES "Gutachten"("id") ON DELETE CASCADE ON UPDATE CASCADE;

