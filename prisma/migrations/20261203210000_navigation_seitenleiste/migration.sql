-- Navigation „klassisch“ entfällt und wird durch „Seitenleiste“ ersetzt.
-- Wer bisher klassisch hatte (eigene Wahl oder Voreinstellung des Mandanten), landet in der gewohnten Reiter-Ansicht (NEU).
UPDATE "Mitgliedschaft" SET "navigation" = 'NEU' WHERE "navigation" = 'KLASSISCH';
UPDATE "Mandant" SET "navigation" = 'NEU' WHERE "navigation" = 'KLASSISCH';

-- Danach den freien Enum-Wert umbenennen (keine Zeile nutzt ihn mehr).
ALTER TYPE "Navigationsart" RENAME VALUE 'KLASSISCH' TO 'SEITENLEISTE';
