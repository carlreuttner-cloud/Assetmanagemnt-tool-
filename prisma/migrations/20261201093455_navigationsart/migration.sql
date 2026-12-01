-- CreateEnum
CREATE TYPE "Navigationsart" AS ENUM ('NEU', 'KLASSISCH');

-- AlterTable
ALTER TABLE "Mandant" ADD COLUMN     "navigation" "Navigationsart" NOT NULL DEFAULT 'NEU';

-- AlterTable
ALTER TABLE "Mitgliedschaft" ADD COLUMN     "navigation" "Navigationsart";
