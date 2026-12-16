-- Verkauf eines Hauses (Ausgangsdaten laut Kaufvertrag und Bankabrechnung)
ALTER TABLE "Haus" ADD COLUMN "verkaufsdatum" DATE,
ADD COLUMN "verkaufspreis" DECIMAL(14,2),
ADD COLUMN "verkaufskosten" DECIMAL(14,2),
ADD COLUMN "kreditabloese" DECIMAL(14,2),
ADD COLUMN "vorfaelligkeit" DECIMAL(14,2),
ADD COLUMN "kaeufer" TEXT,
ADD COLUMN "verkaufQuelle" TEXT;

CREATE INDEX "Haus_mandantId_verkaufsdatum_idx" ON "Haus"("mandantId", "verkaufsdatum");
