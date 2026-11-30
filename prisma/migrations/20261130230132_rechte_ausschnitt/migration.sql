-- AlterTable
ALTER TABLE "Datenfreigabe" ADD COLUMN     "bereich" TEXT,
ADD COLUMN     "hausverwaltungId" TEXT;

-- AddForeignKey
ALTER TABLE "Datenfreigabe" ADD CONSTRAINT "Datenfreigabe_hausverwaltungId_fkey" FOREIGN KEY ("hausverwaltungId") REFERENCES "Hausverwaltung"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Neuer Bereich „Bewertungen“ (vorher Teil von „Häuser“): bestehende Gruppen und Einzelrechte
-- behalten ihren Zugriff, indem die Stufe von „haeuser“ übernommen wird.
UPDATE "Benutzergruppe" SET "bereiche" = "bereiche" || jsonb_build_object('bewertung', "bereiche"->'haeuser')
WHERE jsonb_typeof("bereiche") = 'object' AND "bereiche" ? 'haeuser' AND NOT ("bereiche" ? 'bewertung');
UPDATE "Einzelrecht" SET "bereiche" = "bereiche" || jsonb_build_object('bewertung', "bereiche"->'haeuser')
WHERE jsonb_typeof("bereiche") = 'object' AND "bereiche" ? 'haeuser' AND NOT ("bereiche" ? 'bewertung');
