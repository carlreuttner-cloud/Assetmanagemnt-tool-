-- CreateEnum
CREATE TYPE "PostfachAnbieter" AS ENUM ('MICROSOFT', 'GOOGLE', 'IMAP');

-- CreateEnum
CREATE TYPE "PostfachLaufStatus" AS ENUM ('LAEUFT', 'ERFOLG', 'FEHLER', 'STATUS_VERAENDERT');

-- CreateEnum
CREATE TYPE "PostfachAusloeser" AS ENUM ('ZEITPLAN', 'HAND');

-- AlterTable
ALTER TABLE "EingangMail" ADD COLUMN     "eingegangenAm" TIMESTAMP(3),
ADD COLUMN     "ordner" TEXT,
ADD COLUMN     "teamPostfachId" TEXT;

-- CreateTable
CREATE TABLE "TeamPostfach" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "anbieter" "PostfachAnbieter" NOT NULL,
    "adresse" TEXT NOT NULL,
    "zugang" TEXT NOT NULL,
    "ordnerAusnahmen" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "uhrzeit" TEXT NOT NULL DEFAULT '06:00',
    "modus" "MailModus" NOT NULL DEFAULT 'AUTOMATISCH',
    "aktiv" BOOLEAN NOT NULL DEFAULT true,
    "pausiertGrund" TEXT,
    "letzterLauf" TIMESTAMP(3),
    "letzterErfolg" TIMESTAMP(3),
    "geplantAm" TEXT,
    "angefordertAm" TIMESTAMP(3),
    "laeuftSeit" TIMESTAMP(3),
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeamPostfach_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PostfachLauf" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "teamPostfachId" TEXT NOT NULL,
    "ausloeser" "PostfachAusloeser" NOT NULL DEFAULT 'ZEITPLAN',
    "status" "PostfachLaufStatus" NOT NULL DEFAULT 'LAEUFT',
    "begonnenAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "beendetAm" TIMESTAMP(3),
    "ordner" INTEGER NOT NULL DEFAULT 0,
    "mails" INTEGER NOT NULL DEFAULT 0,
    "neu" INTEGER NOT NULL DEFAULT 0,
    "anhaenge" INTEGER NOT NULL DEFAULT 0,
    "automatisch" INTEGER NOT NULL DEFAULT 0,
    "fehler" TEXT,

    CONSTRAINT "PostfachLauf_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TeamPostfach_mandantId_idx" ON "TeamPostfach"("mandantId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamPostfach_mandantId_adresse_key" ON "TeamPostfach"("mandantId", "adresse");

-- CreateIndex
CREATE INDEX "PostfachLauf_mandantId_begonnenAm_idx" ON "PostfachLauf"("mandantId", "begonnenAm");

-- CreateIndex
CREATE INDEX "PostfachLauf_teamPostfachId_begonnenAm_idx" ON "PostfachLauf"("teamPostfachId", "begonnenAm");

-- CreateIndex
CREATE INDEX "EingangMail_mandantId_nachrichtId_idx" ON "EingangMail"("mandantId", "nachrichtId");

-- CreateIndex
CREATE INDEX "EingangMail_teamPostfachId_idx" ON "EingangMail"("teamPostfachId");

-- AddForeignKey
ALTER TABLE "EingangMail" ADD CONSTRAINT "EingangMail_teamPostfachId_fkey" FOREIGN KEY ("teamPostfachId") REFERENCES "TeamPostfach"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamPostfach" ADD CONSTRAINT "TeamPostfach_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostfachLauf" ADD CONSTRAINT "PostfachLauf_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostfachLauf" ADD CONSTRAINT "PostfachLauf_teamPostfachId_fkey" FOREIGN KEY ("teamPostfachId") REFERENCES "TeamPostfach"("id") ON DELETE CASCADE ON UPDATE CASCADE;

