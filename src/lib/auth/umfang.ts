/**
 * Daten-Umfang (welche Gesellschaften und Häuser ein Benutzer sieht). Reine Funktion.
 *
 * - „Alle Daten“ einer Gruppe: der ganze Mandant.
 * - Freigaben (Gruppe, Benutzer oder bisherige Zuweisungen): Portfolio ⇒ alle seine Gesellschaften,
 *   Gesellschaft ⇒ mit allen, auch künftigen, Häusern, Haus ⇒ nur dieses Haus.
 * - Sperren eines Benutzers werden zuletzt abgezogen und gehen damit jeder Freigabe vor.
 */
export type Freigabe = { freigabe: boolean; portfolioId: string | null; gesellschaftId: string | null; hausId: string | null };

export type Umfang = { gesellschaftIds: string[] | "alle"; hausIds: string[] | "alle" };

export type Bestand = {
  gesellschaften: Array<{ id: string; portfolioId: string | null }>;
  haeuser: Array<{ id: string; gesellschaftId: string }>;
};

export function berechneUmfang(eingabe: { alleDaten: boolean; freigaben: Freigabe[] }, bestand: Bestand): Umfang {
  const sperren = eingabe.freigaben.filter((f) => !f.freigabe);
  const freigaben = eingabe.freigaben.filter((f) => f.freigabe);
  if (eingabe.alleDaten && sperren.length === 0) return { gesellschaftIds: "alle", hausIds: "alle" };

  const g = new Set<string>();
  const h = new Set<string>();
  const gesellschaftenVon = (portfolioId: string) => bestand.gesellschaften.filter((x) => x.portfolioId === portfolioId).map((x) => x.id);
  const haeuserVon = (gesellschaftId: string) => bestand.haeuser.filter((x) => x.gesellschaftId === gesellschaftId).map((x) => x.id);

  if (eingabe.alleDaten) {
    for (const x of bestand.gesellschaften) g.add(x.id);
    for (const x of bestand.haeuser) h.add(x.id);
  }
  for (const f of freigaben) {
    if (f.portfolioId) for (const id of gesellschaftenVon(f.portfolioId)) g.add(id);
    if (f.gesellschaftId) g.add(f.gesellschaftId);
    if (f.hausId) h.add(f.hausId);
  }
  for (const id of g) for (const hid of haeuserVon(id)) h.add(hid);

  for (const f of sperren) {
    const gs = [...(f.portfolioId ? gesellschaftenVon(f.portfolioId) : []), ...(f.gesellschaftId ? [f.gesellschaftId] : [])];
    for (const id of gs) {
      g.delete(id);
      for (const hid of haeuserVon(id)) h.delete(hid);
    }
    if (f.hausId) h.delete(f.hausId);
  }
  const bekannt = new Set(bestand.haeuser.map((x) => x.id));
  return { gesellschaftIds: [...g].sort(), hausIds: [...h].filter((id) => bekannt.has(id)).sort() };
}
