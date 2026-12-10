/** Prüft, ob XML wohlgeformt ist (saxes, wie test/excel-diagramm.test.ts; läuft ohne externe Programme). */
import { SaxesParser } from "saxes";

/** Für bestehende Aufrufer: das Parsen braucht kein externes Programm mehr. */
export const hatXmllint = () => true;

/** Fehlermeldung oder null, wenn das XML wohlgeformt ist (mit Namensräumen). */
export function xmlFehler(xml: Uint8Array | string): string | null {
  const text = typeof xml === "string" ? xml : new TextDecoder().decode(xml);
  try {
    const p = new SaxesParser({ xmlns: true });
    p.on("error", (e) => {
      throw e;
    });
    p.write(text).close();
    return null;
  } catch (e) {
    return String(e).slice(0, 500);
  }
}
