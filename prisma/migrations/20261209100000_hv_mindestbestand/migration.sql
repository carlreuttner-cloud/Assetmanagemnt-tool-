-- Mindestbestand je HV-Konto (Deckung Zins & Tilgung); null = nicht festgelegt
ALTER TABLE "HvKonto" ADD COLUMN "mindestbestand" DECIMAL(14,2);
ALTER TABLE "HvKonto" ADD COLUMN "mindestbestandQuelle" TEXT;
