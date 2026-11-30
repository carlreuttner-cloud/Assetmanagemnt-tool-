import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import MicrosoftEntraID from "next-auth/providers/microsoft-entra-id";
import { verify } from "@node-rs/argon2";
import { z } from "zod";
import { konfigurierteAnbieter, ssoEmail } from "@/lib/auth/sso";
import { basisDb } from "@/lib/db/client";
import { SPERRE, ipAusKopf, istDemoZugang, sperrzustand } from "@/lib/sicherheit/login-sperre";
import { istProduktion } from "@/lib/sicherheit/umgebung";

const anmeldedaten = z.object({
  email: z.email().transform((e) => e.toLowerCase().trim()),
  passwort: z.string().min(1),
});

class FalscheAnmeldung extends CredentialsSignin {
  code = "falsche_anmeldung";
}

/** Zu viele Fehlversuche: Konto oder IP-Adresse vorübergehend gesperrt (Code enthält das Ende der Sperre). */
class GesperrteAnmeldung extends CredentialsSignin {
  constructor(bis: Date) {
    super();
    this.code = `gesperrt_${bis.getTime()}`;
  }
}

/** Schreibt den Versuch ins Protokoll; ein Fehler dabei darf die Anmeldung nicht verhindern. */
async function protokolliere(email: string, ip: string | null, erfolg: boolean, grund: string | null) {
  await basisDb.anmeldeversuch.create({ data: { email: email.slice(0, 200), ip, erfolg, grund } }).catch((e: unknown) => console.error("Anmeldeprotokoll", e));
}

/** Firmenkonten nur, wenn ihre Zugangsdaten in der Umgebung stehen (siehe .env.example). */
const sso = konfigurierteAnbieter().map((a) =>
  a.id === "google"
    ? Google({ clientId: process.env.AUTH_GOOGLE_ID, clientSecret: process.env.AUTH_GOOGLE_SECRET })
    : MicrosoftEntraID({ clientId: process.env.AUTH_MICROSOFT_ENTRA_ID_ID, clientSecret: process.env.AUTH_MICROSOFT_ENTRA_ID_SECRET, issuer: process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER }),
);

/** Benutzer zu einer SSO-Anmeldung: nur vorhandene, aktive Benutzer mit derselben E-Mail. */
async function ssoBenutzer(anbieter: string, profil: Record<string, unknown> | null | undefined, userEmail: string | null | undefined) {
  const email = ssoEmail(anbieter, profil, userEmail);
  if (!email) return null;
  const benutzer = await basisDb.benutzer.findUnique({ where: { email }, select: { id: true, name: true, email: true, aktiv: true } });
  return benutzer?.aktiv ? benutzer : null;
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt", maxAge: 60 * 60 * 12 },
  // Sitzungs-Cookies nur über HTTPS, sobald die App unter einer https-Adresse läuft.
  useSecureCookies: (process.env.APP_URL ?? "").startsWith("https://"),
  pages: { signIn: "/login", error: "/login" },
  logger: {
    // Falsche Passwörter sind kein Serverfehler und sollen das Log nicht füllen.
    error(fehler) {
      if (fehler instanceof CredentialsSignin) return;
      console.error(fehler);
    },
  },
  providers: [
    Credentials({
      credentials: { email: {}, passwort: {} },
      async authorize(eingabe, anfrage) {
        const geprueft = anmeldedaten.safeParse(eingabe);
        if (!geprueft.success) throw new FalscheAnmeldung();
        const { email, passwort } = geprueft.data;
        const ip = ipAusKopf(anfrage?.headers?.get("x-forwarded-for"));
        const jetzt = new Date();
        const seit = new Date(jetzt.getTime() - SPERRE.fensterMinuten * 60_000);

        // Login-Sperre: gezählt werden nur echte Fehlversuche, nicht die während einer Sperre abgewiesenen.
        const zaehlt = { erfolg: false, grund: { in: ["FALSCH", "INAKTIV"] }, zeit: { gte: seit } };
        const [fehlKonto, fehlIp] = await Promise.all([
          basisDb.anmeldeversuch.findMany({ where: { email, ...zaehlt }, select: { zeit: true } }),
          ip ? basisDb.anmeldeversuch.findMany({ where: { ip, ...zaehlt }, select: { zeit: true } }) : Promise.resolve([]),
        ]);
        const sperre = sperrzustand(fehlKonto.map((v) => v.zeit), fehlIp.map((v) => v.zeit), jetzt);
        if (sperre.gesperrt) {
          await protokolliere(email, ip, false, sperre.gesperrt);
          throw new GesperrteAnmeldung(sperre.bis!);
        }
        // Demo-Zugänge der Testdaten sind im Produktionsbetrieb gesperrt.
        if (istProduktion() && istDemoZugang(email)) {
          await protokolliere(email, ip, false, "DEMO_GESPERRT");
          throw new FalscheAnmeldung();
        }

        const benutzer = await basisDb.benutzer.findUnique({ where: { email } });
        if (!benutzer || !benutzer.aktiv) {
          await protokolliere(email, ip, false, benutzer ? "INAKTIV" : "FALSCH");
          throw new FalscheAnmeldung();
        }
        if (!(await verify(benutzer.passwortHash, passwort))) {
          await protokolliere(email, ip, false, "FALSCH");
          throw new FalscheAnmeldung();
        }
        await protokolliere(email, ip, true, null);
        // Altes Protokoll aufräumen (Aufbewahrung 90 Tage); Fehler dabei sind unkritisch.
        await basisDb.anmeldeversuch.deleteMany({ where: { zeit: { lt: new Date(jetzt.getTime() - SPERRE.aufbewahrungTage * 86_400_000) } } }).catch(() => undefined);
        return { id: benutzer.id, name: benutzer.name, email: benutzer.email };
      },
    }),
    ...sso,
  ],
  callbacks: {
    async signIn({ account, profile, user }) {
      if (!account || account.provider === "credentials") return true;
      return (await ssoBenutzer(account.provider, profile as Record<string, unknown> | undefined, user?.email)) !== null;
    },
    async jwt({ token, user, account, profile }) {
      if (account && account.provider !== "credentials") {
        // Die ID des Anbieters zählt nicht; maßgeblich ist der Benutzer der App mit dieser E-Mail.
        const benutzer = await ssoBenutzer(account.provider, profile as Record<string, unknown> | undefined, user?.email);
        if (!benutzer) return null;
        token.benutzerId = benutzer.id;
        token.name = benutzer.name;
        token.email = benutzer.email;
        return token;
      }
      if (user?.id) token.benutzerId = user.id;
      return token;
    },
    session({ session, token }) {
      if (typeof token.benutzerId === "string") session.user.id = token.benutzerId;
      return session;
    },
  },
});
