import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { lese } from "@/lib/dateispeicher";
import { sichererName } from "@/lib/datenraum";
import { berichtDocx, herleitungDocx } from "@/lib/docx/bericht";
import { fuelleExcelVorlage } from "@/lib/excel/vorlage";
import { entpackeZip, zipPuffer, type ZipEintrag } from "@/lib/zip";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { berichtForm, exportErlaubt, type BerichtInhalt } from "@/lib/bericht";
import { ladeMarke } from "@/lib/daten/branding";
import { archivFilter } from "@/lib/daten/quartalsbericht";
import { berichtExcel } from "@/lib/excel/bericht";
import { formatierer } from "@/lib/format";
import { dateiName } from "@/lib/export";
import { berichtPdf } from "@/lib/pdf/bericht";
import { texteAlsBloecke } from "@/lib/analyse/inhalt";
import { ladeMitTexten } from "@/lib/daten/analyse";

/**
 * Export eines archivierten Berichts als PDF oder Excel, erzeugt aus dem eingefrorenen Inhalt.
 * Nur sichtbare Berichte und erst nach der Vier-Augen-Freigabe.
 */
export async function GET(_anfrage: Request, { params }: RouteContext<"/api/berichte/[id]/[format]">) {
  const { id, format } = await params;
  if (format !== "pdf" && format !== "excel" && format !== "zip" && format !== "vorlage" && format !== "word" && format !== "herleitung" && format !== "endfassung" && format !== "seiten") return new Response(null, { status: 404 });
  const kontext = await pruefeZugriff("berichte");
  const sicht = await sichtbarkeit(kontext);
  const b = await kontext.db.bericht.findFirst({ where: { id, ...archivFilter(kontext.rolle, sicht.gesellschaftIds) } });
  if (!b) return new Response(null, { status: 404 });
  const t = texte(kontext.mandant.sprache);
  const f = formatierer(kontext.mandant);
  // Analysen: Texte je Abschnitt aus eigener Tabelle; PDF und Excel bekommen sie als Textblöcke mit eingesetzten Werten
  const mitTexten = await ladeMitTexten(kontext, b.id, b.inhalt as unknown as BerichtInhalt);
  const kompakt = berichtForm(mitTexten.analyse) === "KOMPAKT";
  const inhalt = format === "word" || format === "herleitung" || format === "seiten" ? mitTexten : texteAlsBloecke(mitTexten, t);
  // Die Kompakt-PDF setzt die Texte selbst an ihre Stelle (wie Word)
  const pdfInhalt = kompakt ? mitTexten : inhalt;
  const status = { status: b.status, freigegebenVon: b.freigegebenVonName, freigegebenAm: b.freigegebenAm };
  const kopf = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  const schreiben = darf(kontext.rechte, "berichte", "schreiben");
  if (format === "endfassung") {
    // Jüngste hochgeladene Endfassung: nach der Freigabe für alle, die den Bericht sehen; im Entwurf nur mit Schreibrecht
    if (b.status === "VERWORFEN" || (!exportErlaubt(b.status) && !schreiben)) return new Response(t.berichtswesen.exportGesperrt, { status: 403 });
    const fassung = await kontext.db.berichtsfassung.findFirst({ where: { berichtId: b.id }, orderBy: { version: "desc" }, select: { speicherPfad: true, version: true } });
    if (!fassung) return new Response(null, { status: 404 });
    const datei = await lese(fassung.speicherPfad);
    const endName = dateiName(`${inhalt.titel} ${inhalt.umfang} V${fassung.version}${exportErlaubt(b.status) ? "" : ` ${t.berichtswesen.entwurf}`}`, inhalt.stichtag, "docx");
    return new Response(new Uint8Array(datei), { headers: { ...kopf, "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(endName)}` } });
  }
  if (format === "word") {
    // Word schon im Entwurf (zum Weiterarbeiten), dann mit Kopfzeile „Entwurf“ und Wasserzeichen; nur mit Schreibrecht.
    // Verworfene Berichte nicht; Leser ohne Schreibrecht erst nach der Freigabe.
    if (b.status === "VERWORFEN" || (!exportErlaubt(b.status) && !schreiben)) return new Response(t.berichtswesen.exportGesperrt, { status: 403 });
    const marke = await ladeMarke(kontext, true);
    // Analyse mit gewählter Word-Vorlage: Formatvorlagen gleichen Namens aus der Vorlage
    const vorlageId = inhalt.analyse?.wordVorlageId;
    const vorlage = vorlageId ? await kontext.db.berichtsvorlage.findFirst({ where: { id: vorlageId, format: "DOCX" }, select: { speicherPfad: true } }) : null;
    const datei = await berichtDocx(inhalt, status, t, f, vorlage ? entpackeZip(new Uint8Array(await lese(vorlage.speicherPfad))) : null, marke);
    const wortName = dateiName(`${inhalt.titel} ${inhalt.umfang}${exportErlaubt(b.status) ? "" : ` ${t.berichtswesen.entwurf}`}`, inhalt.stichtag, "docx");
    return new Response(new Uint8Array(datei), { headers: { ...kopf, "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(wortName)}` } });
  }
  if (format === "seiten") {
    // Seitenansicht der Kompaktform (Vorschau im Fenster): die Kompakt-PDF, im Entwurf mit Wasserzeichen und nur mit
    // Schreibrecht (wie Word), nach der Freigabe für alle, die den Bericht sehen
    if (!kompakt) return new Response(null, { status: 404 });
    if (b.status === "VERWORFEN" || (!exportErlaubt(b.status) && !schreiben)) return new Response(t.berichtswesen.exportGesperrt, { status: 403 });
    const pdf = await berichtPdf(inhalt, status, t, f, await ladeMarke(kontext, true));
    return new Response(new Uint8Array(pdf), { headers: { ...kopf, "Content-Type": "application/pdf", "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(dateiName(`${inhalt.titel} ${inhalt.umfang}${exportErlaubt(b.status) ? "" : ` ${t.berichtswesen.entwurf}`}`, inhalt.stichtag, "pdf"))}` } });
  }
  if (format === "herleitung") {
    // Kompaktform: Anhang „Herleitung und Quellen“ als zweite Word-Datei, gleiche Regeln wie Word
    if (berichtForm(inhalt.analyse) !== "KOMPAKT" || !inhalt.analyse?.herleitungAnhang) return new Response(null, { status: 404 });
    if (b.status === "VERWORFEN" || (!exportErlaubt(b.status) && !schreiben)) return new Response(t.berichtswesen.exportGesperrt, { status: 403 });
    const marke = await ladeMarke(kontext, true);
    const datei = await herleitungDocx(inhalt, status, t, f, marke);
    const herleitungName = dateiName(`${inhalt.titel} ${inhalt.umfang} ${t.analysen.kompakt.herleitungTitel}${exportErlaubt(b.status) ? "" : ` ${t.berichtswesen.entwurf}`}`, inhalt.stichtag, "docx");
    return new Response(new Uint8Array(datei), { headers: { ...kopf, "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(herleitungName)}` } });
  }
  if (!exportErlaubt(b.status)) return new Response(t.berichtswesen.exportGesperrt, { status: 403 });
  const name = fuelle(t.berichtswesen.dateiname, { art: inhalt.titel, umfang: inhalt.umfang, datum: inhalt.stichtag }).replace(/[\\/:*?"<>|]/g, " ");
  if (format === "pdf") {
    const pdf = await berichtPdf(pdfInhalt, status, t, f, await ladeMarke(kontext, true));
    return new Response(new Uint8Array(pdf), { headers: { ...kopf, "Content-Type": "application/pdf", "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(`${name}.pdf`)}` } });
  }
  if (format === "vorlage") {
    // Ausgabe im Format der eigenen Vorlage: Excel-Vorlage gefüllt, Word mit den Formatvorlagen der Vorlage. Werte nur aus dem eingefrorenen Bericht.
    if (!inhalt.vorlage || inhalt.vorlage.format === "PDF" || !darf(kontext.rechte, "berichte", "schreiben")) return new Response(null, { status: 404 });
    const v = await kontext.db.berichtsvorlage.findFirst({ where: { id: inhalt.vorlage.id }, select: { speicherPfad: true, format: true } });
    if (!v) return new Response(null, { status: 404 });
    const original = new Uint8Array(await lese(v.speicherPfad));
    if (v.format === "XLSX") {
      const datei = await fuelleExcelVorlage(original, inhalt, status, t, f);
      return new Response(new Uint8Array(datei), { headers: { ...kopf, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`${name} (Vorlage).xlsx`)}` } });
    }
    const marke = await ladeMarke(kontext, true);
    const datei = await berichtDocx(inhalt, status, t, f, entpackeZip(original), marke);
    return new Response(new Uint8Array(datei), { headers: { ...kopf, "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`${name}.docx`)}` } });
  }
  if (format === "zip") {
    // Belege nur mit Leserecht für Dokumente; Dateien werden erneut mandantengebunden geladen.
    if (!inhalt.belege || !darf(kontext.rechte, "dokumente")) return new Response(null, { status: 404 });
    const marke = await ladeMarke(kontext, true);
    const dokumente = await kontext.db.dokument.findMany({ where: { id: { in: inhalt.belege.map((x) => x.id) } }, select: { id: true, speicherPfad: true, dateiname: true, erstelltAm: true } });
    const jeId = new Map(dokumente.map((d) => [d.id, d]));
    const jetzt = new Date();
    const eintraege: ZipEintrag[] = [
      { pfad: `${sichererName(name)}.pdf`, datum: jetzt, komprimieren: false, inhalt: async () => berichtPdf(pdfInhalt, status, t, f, marke) },
      { pfad: `${sichererName(name)}.xlsx`, datum: jetzt, komprimieren: false, inhalt: async () => berichtExcel(inhalt, status, t, f, kontext.design?.art) },
      ...inhalt.belege.flatMap((b) => {
        const d = jeId.get(b.id);
        if (!d) return [];
        const endung = d.dateiname.includes(".") ? d.dateiname.slice(d.dateiname.lastIndexOf(".")) : "";
        return [{ pfad: `${t.berichtswesen.belegOrdner}/${sichererName(`${b.nummer} ${b.titel}`)}${endung}`, datum: d.erstelltAm, komprimieren: false, inhalt: async () => new Uint8Array(await lese(d.speicherPfad)) }];
      }),
    ];
    const zip = await zipPuffer(eintraege);
    return new Response(new Uint8Array(zip), { headers: { ...kopf, "Content-Type": "application/zip", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`${name}.zip`)}` } });
  }
  const xlsx = await berichtExcel(inhalt, status, t, f, kontext.design?.art);
  return new Response(new Uint8Array(xlsx), {
    headers: { ...kopf, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`${name}.xlsx`)}` },
  });
}
