-- AlterEnum
ALTER TYPE "MarktArt" ADD VALUE 'KAUFPREISFAKTOR';

-- AlterTable
ALTER TABLE "Haus" ADD COLUMN     "breitengrad" DECIMAL(9,6),
ADD COLUMN     "laengengrad" DECIMAL(9,6),
ADD COLUMN     "stadtteil" TEXT;

-- AlterTable
ALTER TABLE "Marktdatum" ADD COLUMN     "abgerufenAm" DATE,
ADD COLUMN     "link" TEXT,
ADD COLUMN     "stadtteil" TEXT,
ADD COLUMN     "wertBis" DECIMAL(12,4),
ADD COLUMN     "wertVon" DECIMAL(12,4);
