-- AlterTable
ALTER TABLE "Kredit" ADD COLUMN     "zinsFloor" DECIMAL(9,6),
ADD COLUMN     "zinsanpassungAb" DATE,
ADD COLUMN     "zinsanpassungMonate" INTEGER;
