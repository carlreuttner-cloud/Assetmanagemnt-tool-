-- CreateEnum
CREATE TYPE "NotizSichtbarkeit" AS ENUM ('INTERN', 'GRUPPEN');

-- CreateTable
CREATE TABLE "Notiz" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "zahl" TEXT,
    "gesellschaftId" TEXT,
    "hausId" TEXT,
    "kreditId" TEXT,
    "mieterId" TEXT,
    "dokumentId" TEXT,
    "faelligAm" DATE,
    "erledigtAm" TIMESTAMP(3),
    "erledigtVon" TEXT,
    "sichtbarkeit" "NotizSichtbarkeit" NOT NULL DEFAULT 'INTERN',
    "erwaehntId" TEXT,
    "aufgabeId" TEXT,
    "erstelltVonId" TEXT,
    "erstelltVonName" TEXT NOT NULL,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Notiz_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotizGruppe" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "notizId" TEXT NOT NULL,
    "gruppeId" TEXT NOT NULL,

    CONSTRAINT "NotizGruppe_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Notiz_mandantId_gesellschaftId_idx" ON "Notiz"("mandantId", "gesellschaftId");

-- CreateIndex
CREATE INDEX "Notiz_mandantId_hausId_idx" ON "Notiz"("mandantId", "hausId");

-- CreateIndex
CREATE INDEX "Notiz_mandantId_faelligAm_idx" ON "Notiz"("mandantId", "faelligAm");

-- CreateIndex
CREATE INDEX "NotizGruppe_mandantId_idx" ON "NotizGruppe"("mandantId");

-- CreateIndex
CREATE UNIQUE INDEX "NotizGruppe_notizId_gruppeId_key" ON "NotizGruppe"("notizId", "gruppeId");

-- AddForeignKey
ALTER TABLE "Notiz" ADD CONSTRAINT "Notiz_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notiz" ADD CONSTRAINT "Notiz_gesellschaftId_fkey" FOREIGN KEY ("gesellschaftId") REFERENCES "Gesellschaft"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notiz" ADD CONSTRAINT "Notiz_hausId_fkey" FOREIGN KEY ("hausId") REFERENCES "Haus"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notiz" ADD CONSTRAINT "Notiz_kreditId_fkey" FOREIGN KEY ("kreditId") REFERENCES "Kredit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notiz" ADD CONSTRAINT "Notiz_mieterId_fkey" FOREIGN KEY ("mieterId") REFERENCES "Mieter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notiz" ADD CONSTRAINT "Notiz_dokumentId_fkey" FOREIGN KEY ("dokumentId") REFERENCES "Dokument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notiz" ADD CONSTRAINT "Notiz_erwaehntId_fkey" FOREIGN KEY ("erwaehntId") REFERENCES "Benutzer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notiz" ADD CONSTRAINT "Notiz_erstelltVonId_fkey" FOREIGN KEY ("erstelltVonId") REFERENCES "Benutzer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notiz" ADD CONSTRAINT "Notiz_aufgabeId_fkey" FOREIGN KEY ("aufgabeId") REFERENCES "Aufgabe"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotizGruppe" ADD CONSTRAINT "NotizGruppe_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotizGruppe" ADD CONSTRAINT "NotizGruppe_notizId_fkey" FOREIGN KEY ("notizId") REFERENCES "Notiz"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotizGruppe" ADD CONSTRAINT "NotizGruppe_gruppeId_fkey" FOREIGN KEY ("gruppeId") REFERENCES "Benutzergruppe"("id") ON DELETE CASCADE ON UPDATE CASCADE;
