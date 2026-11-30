/**
 * Läuft einmal beim Start des Servers: prüft die Umgebung (Geheimnisse, Produktionsvorgaben).
 * Bei einem Fehler startet die App nicht; so läuft sie nie mit Platzhalter-Geheimnissen.
 * Der Node-Teil liegt in einer eigenen Datei, damit er nicht in die Edge-Laufzeit gebündelt wird.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "production") {
    const { pruefeStart } = await import("./instrumentation-node");
    pruefeStart();
  }
}
