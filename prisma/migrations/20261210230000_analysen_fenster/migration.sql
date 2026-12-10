-- AlterTable
ALTER TABLE "Bericht" ADD COLUMN     "kiAufrufe" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "Analysetext" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "berichtId" TEXT NOT NULL,
    "abschnitt" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "modell" TEXT NOT NULL,
    "demo" BOOLEAN NOT NULL DEFAULT false,
    "geprueft" JSONB NOT NULL,
    "bestaetigt" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "wunsch" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "bearbeitetVonName" TEXT,
    "bearbeitetAm" TIMESTAMP(3),

    CONSTRAINT "Analysetext_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Analysevorgabe" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "art" "BerichtArt" NOT NULL,
    "gliederung" TEXT[],
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Analysevorgabe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Berichtsfassung" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "berichtId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "dateiname" TEXT NOT NULL,
    "speicherPfad" TEXT NOT NULL,
    "groesse" INTEGER NOT NULL,
    "vergleich" JSONB NOT NULL,
    "hochgeladenVon" TEXT NOT NULL,
    "hochgeladenAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Berichtsfassung_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Analysetext_mandantId_idx" ON "Analysetext"("mandantId");

-- CreateIndex
CREATE UNIQUE INDEX "Analysetext_berichtId_abschnitt_key" ON "Analysetext"("berichtId", "abschnitt");

-- CreateIndex
CREATE UNIQUE INDEX "Analysevorgabe_mandantId_art_key" ON "Analysevorgabe"("mandantId", "art");

-- CreateIndex
CREATE INDEX "Berichtsfassung_mandantId_idx" ON "Berichtsfassung"("mandantId");

-- CreateIndex
CREATE UNIQUE INDEX "Berichtsfassung_berichtId_version_key" ON "Berichtsfassung"("berichtId", "version");

-- AddForeignKey
ALTER TABLE "Analysetext" ADD CONSTRAINT "Analysetext_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Analysetext" ADD CONSTRAINT "Analysetext_berichtId_fkey" FOREIGN KEY ("berichtId") REFERENCES "Bericht"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Analysevorgabe" ADD CONSTRAINT "Analysevorgabe_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Berichtsfassung" ADD CONSTRAINT "Berichtsfassung_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Berichtsfassung" ADD CONSTRAINT "Berichtsfassung_berichtId_fkey" FOREIGN KEY ("berichtId") REFERENCES "Bericht"("id") ON DELETE CASCADE ON UPDATE CASCADE;

