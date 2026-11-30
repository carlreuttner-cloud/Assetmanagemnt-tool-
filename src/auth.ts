import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import MicrosoftEntraID from "next-auth/providers/microsoft-entra-id";
import { verify } from "@node-rs/argon2";
import { z } from "zod";
import { konfigurierteAnbieter, ssoEmail } from "@/lib/auth/sso";
import { basisDb } from "@/lib/db/client";

const anmeldedaten = z.object({
  email: z.email().transform((e) => e.toLowerCase().trim()),
  passwort: z.string().min(1),
});

class FalscheAnmeldung extends CredentialsSignin {
  code = "falsche_anmeldung";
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
      async authorize(eingabe) {
        const geprueft = anmeldedaten.safeParse(eingabe);
        if (!geprueft.success) throw new FalscheAnmeldung();

        const benutzer = await basisDb.benutzer.findUnique({
          where: { email: geprueft.data.email },
        });
        if (!benutzer || !benutzer.aktiv) throw new FalscheAnmeldung();
        if (!(await verify(benutzer.passwortHash, geprueft.data.passwort))) {
          throw new FalscheAnmeldung();
        }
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
