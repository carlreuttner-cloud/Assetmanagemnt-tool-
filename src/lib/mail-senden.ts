import "server-only";
import nodemailer from "nodemailer";

/**
 * Versand einer einzelnen, vom Benutzer ausgelösten E-Mail über SMTP. Einstellungen aus der Umgebung
 * (MAIL_VERSAND_*); lokal fängt der Test-Mailserver Mailpit alles ab (http://localhost:8025).
 * Es gibt keinen automatischen Versand: Aufrufer ist nur die Server-Aktion „Senden“.
 */
export function mailVersandEingerichtet(): boolean {
  return !!process.env.MAIL_VERSAND_HOST && !!process.env.MAIL_VERSAND_ABSENDER;
}

export async function sendeMail(m: { an: string[]; cc: string[]; betreff: string; text: string; antwortAn?: string | null }): Promise<{ nachrichtId: string }> {
  const host = process.env.MAIL_VERSAND_HOST;
  const absender = process.env.MAIL_VERSAND_ABSENDER;
  if (!host || !absender) throw new Error("MAIL_VERSAND nicht eingerichtet");
  const port = Number(process.env.MAIL_VERSAND_PORT || 587);
  const benutzer = process.env.MAIL_VERSAND_BENUTZER;
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    // Lokal (Mailpit) ohne TLS; sonst STARTTLS verlangen
    requireTLS: process.env.MAIL_VERSAND_TLS !== "aus",
    ignoreTLS: process.env.MAIL_VERSAND_TLS === "aus",
    auth: benutzer ? { user: benutzer, pass: process.env.MAIL_VERSAND_PASSWORT ?? "" } : undefined,
  });
  const info = await transport.sendMail({ from: absender, to: m.an, cc: m.cc.length > 0 ? m.cc : undefined, replyTo: m.antwortAn ?? undefined, subject: m.betreff, text: m.text });
  return { nachrichtId: info.messageId };
}
