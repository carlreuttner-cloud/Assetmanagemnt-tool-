import { holeZugriffstoken, liesJson, type Abruf } from "./http";
import { ordnerArtAusName } from "./ordner";
import type { GoogleZugang, MailKopf, OrdnerArt, PostfachLeser, PostfachOrdner } from "./typen";

/**
 * Google Workspace über die Gmail-Schnittstelle, nur mit dem Umfang `gmail.readonly`.
 * `format=raw` liefert die Rohmail und verändert das Kennzeichen UNREAD nicht.
 */
const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me";

type Label = { id: string; name: string; type?: string };
type Nachricht = { id: string; labelIds?: string[]; internalDate?: string; sizeEstimate?: number; raw?: string; payload?: { headers?: Array<{ name: string; value: string }> } };

const FEST: Record<string, OrdnerArt> = { TRASH: "papierkorb", SPAM: "spam", DRAFT: "entwuerfe", SENT: "gesendet" };
/** Systemkennzeichen, die kein eigener Ordner sind (Mails darin liegen auch im Posteingang oder einem Label). */
const KEIN_ORDNER = new Set(["UNREAD", "STARRED", "IMPORTANT", "CHAT", "CATEGORY_PERSONAL", "CATEGORY_SOCIAL", "CATEGORY_PROMOTIONS", "CATEGORY_UPDATES", "CATEGORY_FORUMS"]);

export async function oeffneGoogle(z: GoogleZugang, abruf: Abruf = fetch): Promise<PostfachLeser> {
  const token = await holeZugriffstoken(abruf, "https://oauth2.googleapis.com/token", { client_id: z.clientId, client_secret: z.clientGeheimnis, refresh_token: z.erneuerungsToken, grant_type: "refresh_token" });
  const kopf = async (id: string) => liesJson<Nachricht>(abruf, `${GMAIL}/messages/${id}?format=metadata&metadataHeaders=Message-ID`, token);

  return {
    async ordner() {
      const { labels = [] } = await liesJson<{ labels?: Label[] }>(abruf, `${GMAIL}/labels`, token);
      return labels.filter((l) => !KEIN_ORDNER.has(l.id)).map((l): PostfachOrdner => ({ id: l.id, name: l.name, art: FEST[l.id] ?? (l.type === "system" ? null : ordnerArtAusName(l.name)) }));
    },
    async liste(ordner, seit) {
      const ids: string[] = [];
      let seite: string | undefined;
      do {
        const q = encodeURIComponent(`after:${Math.floor(seit.getTime() / 1000)}`);
        const r: { messages?: Array<{ id: string }>; nextPageToken?: string } = await liesJson(abruf, `${GMAIL}/messages?labelIds=${encodeURIComponent(ordner.id)}&q=${q}&maxResults=200${seite ? `&pageToken=${encodeURIComponent(seite)}` : ""}`, token);
        ids.push(...(r.messages ?? []).map((m) => m.id));
        seite = r.nextPageToken;
      } while (seite && ids.length < 2000);
      const koepfe: MailKopf[] = [];
      for (const id of ids) {
        const m = await kopf(id);
        koepfe.push({
          id,
          gelesen: !(m.labelIds ?? []).includes("UNREAD"),
          eingegangenAm: m.internalDate ? new Date(Number(m.internalDate)) : null,
          nachrichtId: m.payload?.headers?.find((h) => h.name.toLowerCase() === "message-id")?.value ?? null,
          groesse: m.sizeEstimate ?? null,
          hatAnhang: null,
        });
      }
      return koepfe;
    },
    async rohmail(_ordner, id) {
      const m = await liesJson<Nachricht>(abruf, `${GMAIL}/messages/${id}?format=raw`, token);
      return Buffer.from(m.raw ?? "", "base64url");
    },
    async gelesen(_ordner, ids) {
      const status = new Map<string, boolean>();
      for (const id of ids) status.set(id, !((await liesJson<Nachricht>(abruf, `${GMAIL}/messages/${id}?format=minimal`, token)).labelIds ?? []).includes("UNREAD"));
      return status;
    },
    async schliesse() {},
  };
}
