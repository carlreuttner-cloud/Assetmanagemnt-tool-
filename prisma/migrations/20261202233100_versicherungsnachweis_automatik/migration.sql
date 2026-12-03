-- Pflichtdokument „Nachweis Gebäudeversicherung“ mit der Ansicht „Versicherungen“ verknüpfen:
-- Der Stand ergibt sich zusätzlich aus der laufenden Gebäudepolice (nichts doppelt pflegen).
-- Eigene Mandanten-Vorgaben mit anderem Namen bleiben unverändert.
UPDATE "Dokumentvorgabe" SET "automatik" = 'VERSICHERUNG' WHERE "bezug" = 'HAUS' AND "name" = 'Nachweis Gebäudeversicherung' AND "automatik" IS NULL;
