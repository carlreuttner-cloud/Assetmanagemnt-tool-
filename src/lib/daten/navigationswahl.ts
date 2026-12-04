import "server-only";
import { basisDb } from "@/lib/db/client";
import type { Kontext } from "@/lib/auth/kontext";
import { NAVIGATION_STANDARD, type Navigationsart } from "@/lib/navigation";

/**
 * Eigene Wahl der Navigation (Reiter, Seitenleiste, Arbeitsbereiche) des angemeldeten Benutzers im aktiven Mandanten.
 * Reine Anzeige-Einstellung: ändert keine fachlichen Daten und steht deshalb nicht im Änderungsprotokoll.
 * Bei „Ansicht als …“ wird die Wahl des Admins gespeichert, nicht die des angesehenen Benutzers.
 */
export async function speichereNavigationswahl(kontext: Kontext, art: Navigationsart): Promise<void> {
  await basisDb.mitgliedschaft.updateMany({ where: { mandantId: kontext.mandant.id, benutzerId: kontext.benutzer.id }, data: { navigation: art } });
}

/** Voreinstellung des Mandanten ändern (mit Eintrag im Änderungsprotokoll). Die eigene Wahl einzelner Benutzer bleibt. */
export async function speichereNavigationVoreinstellung(kontext: Kontext, art: Navigationsart): Promise<void> {
  const vorher = kontext.navigation?.voreinstellung ?? NAVIGATION_STANDARD;
  if (vorher === art) return;
  await basisDb.$transaction([
    basisDb.mandant.update({ where: { id: kontext.mandant.id }, data: { navigation: art } }),
    basisDb.aenderungsprotokoll.create({
      data: {
        mandantId: kontext.mandant.id,
        benutzerId: kontext.benutzer.id,
        tabelle: "Mandant",
        datensatzId: kontext.mandant.id,
        aktion: "GEAENDERT",
        alteWerte: { navigation: vorher },
        neueWerte: { navigation: art },
      },
    }),
  ]);
}

/** Wie viele Benutzer des Mandanten selbst umgeschaltet haben. */
export async function zaehleNavigationswahl(kontext: Kontext): Promise<{ anzahl: number; gesamt: number }> {
  const [anzahl, gesamt] = await Promise.all([
    basisDb.mitgliedschaft.count({ where: { mandantId: kontext.mandant.id, navigation: { not: null } } }),
    basisDb.mitgliedschaft.count({ where: { mandantId: kontext.mandant.id } }),
  ]);
  return { anzahl, gesamt };
}
