-- CreateEnum
CREATE TYPE "MarktrechercheStatus" AS ENUM ('OFFEN', 'ERLEDIGT');

-- CreateTable
CREATE TABLE "Marktrecherche" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "ort" TEXT NOT NULL,
    "status" "MarktrechercheStatus" NOT NULL DEFAULT 'OFFEN',
    "vorschlaege" JSONB NOT NULL,
    "verworfen" JSONB,
    "hinweise" JSONB,
    "modell" TEXT NOT NULL,
    "gestartetVon" TEXT NOT NULL,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "abgeschlossenAm" TIMESTAMP(3),

    CONSTRAINT "Marktrecherche_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarktquelleAngebot" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "quelle" TEXT NOT NULL,
    "kosten" TEXT NOT NULL,
    "stand" DATE NOT NULL,
    "notiz" TEXT,
    "eingetragenVon" TEXT NOT NULL,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarktquelleAngebot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Marktrecherche_mandantId_ort_erstelltAm_idx" ON "Marktrecherche"("mandantId", "ort", "erstelltAm");

-- CreateIndex
CREATE INDEX "MarktquelleAngebot_mandantId_quelle_stand_idx" ON "MarktquelleAngebot"("mandantId", "quelle", "stand");

-- AddForeignKey
ALTER TABLE "Marktrecherche" ADD CONSTRAINT "Marktrecherche_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarktquelleAngebot" ADD CONSTRAINT "MarktquelleAngebot_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
