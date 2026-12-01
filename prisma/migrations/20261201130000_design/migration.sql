-- CreateEnum
CREATE TYPE "Design" AS ENUM ('KLASSISCH', 'WARM', 'MODERN');

-- AlterTable
ALTER TABLE "Mandant" ADD COLUMN     "design" "Design" NOT NULL DEFAULT 'KLASSISCH';

-- AlterTable
ALTER TABLE "Mitgliedschaft" ADD COLUMN     "design" "Design";
