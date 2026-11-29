-- CreateTable
CREATE TABLE "DcfRechnung" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "hausId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "haltedauer" INTEGER NOT NULL,
    "mietsteigerung" DECIMAL(9,4) NOT NULL,
    "mietausfall" DECIMAL(9,4) NOT NULL,
    "bewirtschaftung" DECIMAL(9,4) NOT NULL,
    "instandhaltungQm" DECIMAL(9,2) NOT NULL,
    "kostensteigerung" DECIMAL(9,4) NOT NULL,
    "diskontzins" DECIMAL(9,4) NOT NULL,
    "exitRendite" DECIMAL(9,4) NOT NULL,
    "verkaufskosten" DECIMAL(9,4) NOT NULL,
    "leerstandEinrechnen" BOOLEAN NOT NULL DEFAULT true,
    "notiz" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DcfRechnung_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DcfRechnung_mandantId_idx" ON "DcfRechnung"("mandantId");

-- CreateIndex
CREATE INDEX "DcfRechnung_hausId_idx" ON "DcfRechnung"("hausId");

-- AddForeignKey
ALTER TABLE "DcfRechnung" ADD CONSTRAINT "DcfRechnung_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DcfRechnung" ADD CONSTRAINT "DcfRechnung_hausId_fkey" FOREIGN KEY ("hausId") REFERENCES "Haus"("id") ON DELETE CASCADE ON UPDATE CASCADE;
