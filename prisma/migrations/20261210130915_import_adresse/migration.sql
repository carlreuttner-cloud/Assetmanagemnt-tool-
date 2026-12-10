-- CreateEnum
CREATE TYPE "MailModus" AS ENUM ('NUR_VORSCHLAGEN', 'AUTOMATISCH');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "EingangQuelle" ADD VALUE 'IMPORT_ADRESSE';
ALTER TYPE "EingangQuelle" ADD VALUE 'TEAM_POSTFACH';

-- AlterTable
ALTER TABLE "EingangMail" ADD COLUMN     "weitergeleitetVon" TEXT;

-- AlterTable
ALTER TABLE "Einspielsitzung" ADD COLUMN     "quelle" "ImportQuelle" NOT NULL DEFAULT 'FENSTER',
ALTER COLUMN "benutzerId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "MailAbsender" ADD COLUMN     "weiterleiter" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "MailPostfach" ADD COLUMN     "automatikArten" TEXT[] DEFAULT ARRAY['MIETERLISTE', 'KREDITBUCHUNGEN', 'KONTOAUSZUG', 'HV_BERICHT', 'SALDENBESTAETIGUNG', 'LEERSTANDSLISTE']::TEXT[],
ADD COLUMN     "modus" "MailModus" NOT NULL DEFAULT 'AUTOMATISCH';

-- AlterTable
ALTER TABLE "Mandant" ADD COLUMN     "tagesberichtEmpfaenger" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "tagesberichtGesendet" TEXT,
ADD COLUMN     "tagesberichtUhrzeit" TEXT NOT NULL DEFAULT '18:00';

