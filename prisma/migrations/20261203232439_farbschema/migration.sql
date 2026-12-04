-- CreateEnum
CREATE TYPE "Farbschema" AS ENUM ('HELL', 'DUNKEL', 'AUTOMATISCH');

-- AlterTable
ALTER TABLE "Mandant" ADD COLUMN     "farbschema" "Farbschema" NOT NULL DEFAULT 'HELL';

-- AlterTable
ALTER TABLE "Mitgliedschaft" ADD COLUMN     "farbschema" "Farbschema";
