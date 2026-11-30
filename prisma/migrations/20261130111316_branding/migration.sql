-- CreateTable
CREATE TABLE "Mandantmarke" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "anzeigename" TEXT,
    "farbe" TEXT,
    "fusszeile" TEXT,
    "logoPfad" TEXT,
    "logoMime" TEXT,
    "logoName" TEXT,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Mandantmarke_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Mandantmarke_mandantId_key" ON "Mandantmarke"("mandantId");

-- AddForeignKey
ALTER TABLE "Mandantmarke" ADD CONSTRAINT "Mandantmarke_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
