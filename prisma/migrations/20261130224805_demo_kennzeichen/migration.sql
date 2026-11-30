-- AlterTable
ALTER TABLE "Mandant" ADD COLUMN     "istDemo" BOOLEAN NOT NULL DEFAULT false;

-- Der bestehende Vorführ-Mandant gilt als Demo (lässt sich mit „Demo zurücksetzen“ neu aufbauen).
UPDATE "Mandant" SET "istDemo" = true WHERE "slug" = 'cr-demo';
