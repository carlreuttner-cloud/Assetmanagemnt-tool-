-- CreateTable
CREATE TABLE "Hausbudget" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "hausId" TEXT NOT NULL,
    "jahr" INTEGER NOT NULL,
    "status" "PlanStatus" NOT NULL DEFAULT 'ENTWURF',
    "quelle" TEXT,
    "beschlossenAm" DATE,
    "umsatzerloese" DECIMAL(14,2),
    "sonstigeErtraege" DECIMAL(14,2),
    "materialaufwand" DECIMAL(14,2),
    "personalaufwand" DECIMAL(14,2),
    "sonstigeAufwendungen" DECIMAL(14,2),
    "abschreibungen" DECIMAL(14,2),
    "zinsaufwendungen" DECIMAL(14,2),
    "investitionen" DECIMAL(14,2),
    "notiz" TEXT,
    "erstelltVon" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Hausbudget_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Hausbudget_mandantId_idx" ON "Hausbudget"("mandantId");

-- CreateIndex
CREATE UNIQUE INDEX "Hausbudget_hausId_jahr_key" ON "Hausbudget"("hausId", "jahr");

-- AddForeignKey
ALTER TABLE "Hausbudget" ADD CONSTRAINT "Hausbudget_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Hausbudget" ADD CONSTRAINT "Hausbudget_hausId_fkey" FOREIGN KEY ("hausId") REFERENCES "Haus"("id") ON DELETE CASCADE ON UPDATE CASCADE;
