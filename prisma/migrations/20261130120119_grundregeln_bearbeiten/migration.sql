-- CreateTable
CREATE TABLE "Wertquelle" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "tabelle" TEXT NOT NULL,
    "datensatzId" TEXT NOT NULL,
    "feld" TEXT NOT NULL,
    "alterWert" TEXT,
    "neuerWert" TEXT,
    "benutzerId" TEXT,
    "benutzerName" TEXT NOT NULL,
    "zeitpunkt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Wertquelle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ueberschreibung" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "bezug" TEXT NOT NULL,
    "bezugId" TEXT NOT NULL,
    "kennzahl" TEXT NOT NULL,
    "wert" DECIMAL(18,6) NOT NULL,
    "benutzerId" TEXT,
    "benutzerName" TEXT NOT NULL,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "aufgehobenAm" TIMESTAMP(3),
    "aufgehobenVon" TEXT,

    CONSTRAINT "Ueberschreibung_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Wertquelle_mandantId_tabelle_datensatzId_idx" ON "Wertquelle"("mandantId", "tabelle", "datensatzId");

-- CreateIndex
CREATE INDEX "Ueberschreibung_mandantId_bezug_bezugId_idx" ON "Ueberschreibung"("mandantId", "bezug", "bezugId");

-- AddForeignKey
ALTER TABLE "Wertquelle" ADD CONSTRAINT "Wertquelle_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ueberschreibung" ADD CONSTRAINT "Ueberschreibung_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
