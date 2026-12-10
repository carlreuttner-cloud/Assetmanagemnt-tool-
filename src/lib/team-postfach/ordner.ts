import type { OrdnerArt, PostfachOrdner } from "./typen";

/** Ordner, die nie abgeglichen werden: Papierkorb, Spam, Entwürfe, Gesendet (und der Postausgang). */
const NAMEN: Record<OrdnerArt, string[]> = {
  papierkorb: ["papierkorb", "gelöschte elemente", "geloeschte elemente", "gelöschte objekte", "gelöscht", "deleted items", "deleted messages", "deleted", "trash", "bin"],
  spam: ["spam", "junk", "junk-e-mail", "junk e-mail", "junk email", "junk-email", "bulk mail", "unerwünscht", "werbung"],
  entwuerfe: ["entwürfe", "entwuerfe", "drafts", "draft"],
  gesendet: ["gesendet", "gesendete elemente", "gesendete objekte", "sent", "sent items", "sent mail", "sent messages"],
  postausgang: ["postausgang", "outbox"],
};

const klein = (s: string) => s.trim().toLowerCase();

/** Art eines Ordners aus seinem Namen (letzter Teil des Pfads), falls das Postfach keine Kennzeichnung liefert. */
export function ordnerArtAusName(name: string): OrdnerArt | null {
  const letzter = klein(name.split(/[/.\\]/).filter(Boolean).pop() ?? name);
  const ganz = klein(name);
  for (const art of Object.keys(NAMEN) as OrdnerArt[]) if (NAMEN[art].includes(letzter) || NAMEN[art].includes(ganz)) return art;
  return null;
}

/** Zusätzliche Ausnahmen des Mandanten: ganzer Name oder Pfadanfang, Groß-/Kleinschreibung egal. */
export function istAusgenommen(o: Pick<PostfachOrdner, "name" | "art">, ausnahmen: string[]): boolean {
  if (o.art) return true;
  const name = klein(o.name);
  return ausnahmen.map(klein).filter(Boolean).some((a) => name === a || name.startsWith(`${a}/`) || name.split("/").pop() === a);
}

export const ordnerAusnahmenAus = (text: string) => [...new Set(text.split(/[\n,;]/).map((s) => s.trim()).filter(Boolean))].slice(0, 50);
