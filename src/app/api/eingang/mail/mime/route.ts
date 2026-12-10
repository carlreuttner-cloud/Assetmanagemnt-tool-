/**
 * Dieselbe Annahme wie /api/eingang/mail unter einer Adresse, die auf „mime“ endet: Mailgun liefert die Rohmail
 * (`body-mime`) nur an Ziele, deren Adresse so endet. Prüfung der Signatur (timingSafeEqual( in
 * src/lib/mail-webhook.ts) und alle Grenzen stehen in der gemeinsamen Route.
 */
export { POST } from "../route";
