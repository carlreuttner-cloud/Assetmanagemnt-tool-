-- AlterEnum
ALTER TYPE "ImportArt" ADD VALUE 'KONTOAUSZUG';

-- AlterTable
ALTER TABLE "Kreditsaldo" ADD COLUMN     "importvorgangId" TEXT;

-- AddForeignKey
ALTER TABLE "Kreditsaldo" ADD CONSTRAINT "Kreditsaldo_importvorgangId_fkey" FOREIGN KEY ("importvorgangId") REFERENCES "Importvorgang"("id") ON DELETE SET NULL ON UPDATE CASCADE;
