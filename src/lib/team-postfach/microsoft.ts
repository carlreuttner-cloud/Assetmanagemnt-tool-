import { holeZugriffstoken, liesJson, lies, type Abruf } from "./http";
import { ordnerArtAusName } from "./ordner";
import type { MailKopf, MicrosoftZugang, OrdnerArt, PostfachLeser, PostfachOrdner } from "./typen";

/**
 * Microsoft 365 über Microsoft Graph, nur mit der Anwendungsberechtigung `Mail.Read` (nicht Mail.ReadWrite).
 * Empfehlung: Zugriff der Anwendung per „RBAC for Applications“ in Exchange Online auf genau dieses Postfach
 * beschränken. Die Rohmail kommt über `/messages/{id}/$value`; dieser Abruf verändert `isRead` nicht.
 */
const GRAPH = "https://graph.microsoft.com/v1.0";

type GraphOrdner = { id: string; displayName: string; childFolderCount?: number; wellKnownName?: string | null };
type GraphMail = { id: string; isRead?: boolean; receivedDateTime?: string; internetMessageId?: string; hasAttachments?: boolean };
type Seite<T> = { value: T[]; "@odata.nextLink"?: string };

const FEST: Record<string, OrdnerArt> = { deleteditems: "papierkorb", recoverableitemsdeletions: "papierkorb", junkemail: "spam", drafts: "entwuerfe", sentitems: "gesendet", outbox: "postausgang" };

export async function oeffneMicrosoft(z: MicrosoftZugang, adresse: string, abruf: Abruf = fetch): Promise<PostfachLeser> {
  const token = await holeZugriffstoken(abruf, `https://login.microsoftonline.com/${encodeURIComponent(z.verzeichnisId)}/oauth2/v2.0/token`, {
    client_id: z.anwendungId,
    client_secret: z.geheimnis,
    scope: "https://graph.microsoft.com/.default",
    grant_type: "client_credentials",
  });
  const basis = `${GRAPH}/users/${encodeURIComponent(adresse)}`;
  const alle = async <T>(url: string, hoechstens = 5000): Promise<T[]> => {
    const ergebnis: T[] = [];
    let naechste: string | undefined = url;
    while (naechste && ergebnis.length < hoechstens) {
      const s: Seite<T> = await liesJson<Seite<T>>(abruf, naechste, token);
      ergebnis.push(...s.value);
      naechste = s["@odata.nextLink"];
    }
    return ergebnis;
  };

  return {
    async ordner() {
      // Feste Ordner (Papierkorb, Spam, Entwürfe, Gesendet) über ihre sprachunabhängigen Namen bestimmen
      const fest = new Map<string, OrdnerArt>();
      for (const name of Object.keys(FEST)) {
        try {
          const o = await liesJson<GraphOrdner>(abruf, `${basis}/mailFolders/${name}?$select=id`, token);
          fest.set(o.id, FEST[name]);
        } catch {
          // Ordner gibt es in diesem Postfach nicht
        }
      }
      const ergebnis: PostfachOrdner[] = [];
      const lauf = async (url: string, pfad: string, geerbt: OrdnerArt | null, tiefe: number) => {
        for (const o of await alle<GraphOrdner>(url, 1000)) {
          const name = pfad ? `${pfad}/${o.displayName}` : o.displayName;
          const art = geerbt ?? fest.get(o.id) ?? ordnerArtAusName(o.displayName);
          ergebnis.push({ id: o.id, name, art });
          if ((o.childFolderCount ?? 0) > 0 && tiefe < 6) await lauf(`${basis}/mailFolders/${o.id}/childFolders?$top=100&$select=id,displayName,childFolderCount`, name, art, tiefe + 1);
        }
      };
      await lauf(`${basis}/mailFolders?$top=100&$select=id,displayName,childFolderCount`, "", null, 0);
      return ergebnis;
    },
    async liste(ordner, seit) {
      const filter = encodeURIComponent(`receivedDateTime ge ${seit.toISOString()}`);
      const mails = await alle<GraphMail>(`${basis}/mailFolders/${ordner.id}/messages?$top=100&$select=id,isRead,receivedDateTime,internetMessageId,hasAttachments&$filter=${filter}`, 2000);
      return mails.map((m): MailKopf => ({ id: m.id, gelesen: m.isRead ?? false, eingegangenAm: m.receivedDateTime ? new Date(m.receivedDateTime) : null, nachrichtId: m.internetMessageId ?? null, groesse: null, hatAnhang: m.hasAttachments ?? null }));
    },
    async rohmail(_ordner, id) {
      return Buffer.from(await (await lies(abruf, `${basis}/messages/${id}/$value`, token)).arrayBuffer());
    },
    async gelesen(_ordner, ids) {
      const status = new Map<string, boolean>();
      for (const id of ids) status.set(id, (await liesJson<GraphMail>(abruf, `${basis}/messages/${id}?$select=id,isRead`, token)).isRead ?? false);
      return status;
    },
    async schliesse() {},
  };
}
