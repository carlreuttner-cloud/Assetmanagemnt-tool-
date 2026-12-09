/**
 * Liest die sichtbare Ansicht (#inhalt) für den Ersatz-Export: Kacheln und Tabellen so, wie sie
 * angezeigt werden (Monat/Jahr-Zellen in zwei Spalten geteilt, Stichtag/Quelle je Zelle als Notiz).
 * Nur im Browser; die Umwandlung ins Exportmodell macht src/lib/export/ansicht.ts.
 */
import type { GeleseneAnsicht, GeleseneKachel, GeleseneTabelle, GeleseneZelle } from "./ansicht";

/**
 * Zelltext so, wie er angezeigt wird, ohne ⓘ, Bildschirmleser-Texte, Quellenzeilen und Bedienelemente
 * (Knöpfe wie „+ Notiz“, Teile, die beim Drucken wegfallen).
 */
export function sichtbarerText(el: Element): string {
  const weg = new Set(
    Array.from(el.querySelectorAll('.sr-only, [aria-hidden="true"], .quellen-info > *, button, [data-nicht-drucken], [data-kachel-ton]'))
      .map((x) => x.textContent?.trim())
      .filter(Boolean),
  );
  return (el as HTMLElement).innerText
    .replace(/ /g, " ")
    .split("\n")
    .map((z) => z.trim())
    .map((z) => z.replace(/ⓘ/g, "").trim())
    .filter((z) => z && !weg.has(z))
    .join("\n");
}

/** Stichtag- und Quellenangaben innerhalb eines Elements (auch wenn ausgeblendet). */
export function quellenText(el: Element): string {
  return Array.from(el.querySelectorAll(".quellen-info"))
    .map((q) => Array.from(q.children).map((z) => z.textContent?.trim()).filter(Boolean).join("\n"))
    .filter(Boolean)
    .join("\n");
}

/** Liest eine HTML-Tabelle als Raster; Zellen mit Monat/Jahr (data-teile) werden in zwei Spalten geteilt. */
function leseTabelle(tabelle: HTMLTableElement, monat: string, jahr: string): GeleseneZelle[][] {
  const zeilen = Array.from(tabelle.rows);
  const geteilt = new Map<number, number>();
  const raster = zeilen.map((tr) => {
    const ausgabe: Array<{ zelle: HTMLTableCellElement; spalte: number }> = [];
    let spalte = 0;
    for (const zelle of Array.from(tr.cells)) {
      ausgabe.push({ zelle, spalte });
      const teile = zelle.querySelector("[data-teile]");
      if (teile && zelle.colSpan === 1) geteilt.set(spalte, Math.max(geteilt.get(spalte) ?? 1, teile.querySelectorAll("[data-teil]").length));
      spalte += zelle.colSpan;
    }
    return ausgabe;
  });
  const breite = (s: number) => geteilt.get(s) ?? 1;
  return raster.map((zellen) => {
    const ergebnis: GeleseneZelle[] = [];
    for (const { zelle, spalte } of zellen) {
      const kopf = zelle.tagName === "TH" && zelle.closest("thead") != null;
      const notiz = quellenText(zelle);
      const ziel = Array.from({ length: zelle.colSpan }, (_, i) => breite(spalte + i)).reduce((a, b) => a + b, 0);
      const teile = zelle.querySelector("[data-teile]");
      if (kopf && breite(spalte) > 1) {
        const text = sichtbarerText(zelle).replace(/\s*\((Monat|Jahr) \/ (Monat|Jahr)\)\s*$/i, "");
        ergebnis.push({ text: `${text} – ${monat}`, notiz, kopf }, { text: `${text} – ${jahr}`, notiz: "", kopf });
        for (let i = 2; i < ziel; i++) ergebnis.push({ text: "", notiz: "", kopf });
      } else if (teile && ziel > 1) {
        const werte = Array.from(teile.querySelectorAll("[data-teil]")).map((t) => sichtbarerText(t));
        for (let i = 0; i < ziel; i++) ergebnis.push({ text: werte[i] ?? "", notiz: i === 0 ? notiz : "", kopf });
      } else {
        ergebnis.push({ text: sichtbarerText(zelle), notiz, kopf });
        for (let i = 1; i < ziel; i++) ergebnis.push({ text: "", notiz: "", kopf });
      }
    }
    return ergebnis;
  });
}

/** Liest Kacheln und Tabellen der Ansicht. */
export function leseAnsicht(inhalt: HTMLElement, monat: string, jahr: string): GeleseneAnsicht {
  const seitenTitel = inhalt.querySelector("h1")?.textContent?.trim() || document.title;
  const kacheln: GeleseneKachel[] = Array.from(inhalt.querySelectorAll("[data-kachel]")).map((k) => {
    const wert = k.querySelector("[data-kachel-wert]");
    const unter = k.querySelector("[data-kachel-unter]");
    const titel = k.querySelector("[data-kachel-titel]");
    // Bewertung der Kachel („kritisch“, „auffällig“) als Zusatz, nicht im Titel
    const ton = k.querySelector("[data-kachel-ton]")?.textContent?.trim() ?? "";
    return {
      titel: titel ? sichtbarerText(titel).split("\n")[0] : "",
      wert: wert ? sichtbarerText(wert) : "",
      unter: [ton, unter ? sichtbarerText(unter) : ""].filter(Boolean).join("\n"),
      quelle: quellenText(k),
    };
  });
  // Zugeklappte Bereiche mit Tabellen kurz öffnen, damit der Text wie angezeigt gelesen wird;
  // Großschreibung per CSS (Spaltenköpfe) beim Lesen aufheben, damit „Soll-Miete“ nicht „SOLL-MIETE“ wird.
  const zu = Array.from(inhalt.querySelectorAll("details:not([open])")).filter((d) => d.querySelector("table")) as HTMLDetailsElement[];
  zu.forEach((d) => (d.open = true));
  const stil = document.createElement("style");
  stil.textContent = "#inhalt, #inhalt * { text-transform: none !important; }";
  document.head.appendChild(stil);
  try {
    const elemente = Array.from(inhalt.querySelectorAll("table"));
    const tabellen = elemente.map((tabelle, n): GeleseneTabelle => {
      const ueberschrift =
        tabelle.closest("section")?.querySelector("h2")?.textContent?.trim() || tabelle.caption?.textContent?.trim() || (elemente.length === 1 ? seitenTitel : `${seitenTitel} ${n + 1}`);
      const summary = tabelle.closest("details")?.querySelector("summary");
      return {
        ueberschrift,
        gruppe: summary ? sichtbarerText(summary).split("\n")[0] : null,
        raster: leseTabelle(tabelle, monat, jahr),
        fuss: Array.from(tabelle.rows).map((r) => r.parentElement?.tagName === "TFOOT"),
        // Aufklapp-Zeilen (eine Zelle über die ganze Breite, z. B. Herleitung unter einer Zeile)
        breit: Array.from(tabelle.rows).map((r) => r.cells.length === 1 && r.cells[0].colSpan > 1),
        kopfZeilen: tabelle.tHead ? tabelle.tHead.rows.length : 0,
      };
    });
    return { seitenTitel, kacheln, tabellen };
  } finally {
    stil.remove();
    zu.forEach((d) => (d.open = false));
  }
}

/** Aktive Filter der Ansicht in Worten (gewählter Reiter, Auswahlfelder). */
export function filterInWorten(inhalt: HTMLElement): string {
  return [
    ...Array.from(inhalt.querySelectorAll("[data-reiter] [aria-current]")).map((a) => a.textContent?.trim()),
    ...Array.from(inhalt.querySelectorAll("[data-auswahl-filter] select")).map((x) => (x as HTMLSelectElement).selectedOptions[0]?.textContent?.trim()),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Darstellungs-Eigenschaften, die beim Umwandeln ins Bild fest ins SVG geschrieben werden (CSS-Variablen, Klassen). */
const SVG_STIL = ["fill", "stroke", "stroke-width", "stroke-dasharray", "stroke-linecap", "stroke-linejoin", "opacity", "fill-opacity", "stroke-opacity", "font-size", "font-family", "font-weight", "text-anchor", "dominant-baseline", "visibility", "display"];

/** SVG-Diagramm als PNG in doppelter Auflösung (für Seiten ohne eigenes Exportmodell). */
async function svgAlsPng(svg: SVGSVGElement): Promise<{ png: string; breite: number; hoehe: number } | null> {
  const r = svg.getBoundingClientRect();
  const klon = svg.cloneNode(true) as SVGSVGElement;
  const quellen = [svg, ...Array.from(svg.querySelectorAll("*"))];
  const ziele = [klon, ...Array.from(klon.querySelectorAll("*"))];
  quellen.forEach((q, i) => {
    const stil = getComputedStyle(q);
    const ziel = ziele[i] as SVGElement;
    ziel.setAttribute("style", SVG_STIL.map((e) => `${e}:${stil.getPropertyValue(e)}`).join(";"));
    ziel.removeAttribute("class");
  });
  klon.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  klon.setAttribute("width", String(r.width));
  klon.setAttribute("height", String(r.height));
  const bild = new Image();
  try {
    await new Promise<void>((fertig, fehler) => {
      bild.onload = () => fertig();
      bild.onerror = () => fehler(new Error("SVG nicht lesbar"));
      bild.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(klon))}`;
    });
    const leinwand = document.createElement("canvas");
    leinwand.width = Math.round(r.width * 2);
    leinwand.height = Math.round(r.height * 2);
    const ctx = leinwand.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, leinwand.width, leinwand.height);
    ctx.scale(2, 2);
    ctx.drawImage(bild, 0, 0, r.width, r.height);
    return { png: leinwand.toDataURL("image/png"), breite: r.width, hoehe: r.height };
  } catch {
    return null;
  }
}

/**
 * Diagramme der Ansicht als Bilder: große SVG-Grafiken (role="img", mindestens 240 × 100 px) außerhalb
 * der Kacheln, höchstens vier. Titel aus der Überschrift des Abschnitts bzw. der Beschriftung.
 */
/** Nächste Überschrift über dem Diagramm: in der kleinsten umgebenden Karte die letzte Überschrift vor dem Diagramm. */
function naechsteUeberschrift(svg: Element, grenze: HTMLElement): string {
  for (let e = svg.parentElement; e && e !== grenze; e = e.parentElement) {
    const vorher = Array.from(e.querySelectorAll("h2, h3, h4")).filter((h) => h.compareDocumentPosition(svg) & Node.DOCUMENT_POSITION_FOLLOWING);
    const h = vorher.at(-1);
    if (h) return sichtbarerText(h as HTMLElement).split("\n")[0].trim();
  }
  return "";
}

export async function leseDiagramme(inhalt: HTMLElement): Promise<Array<{ titel: string; png: string; breite: number; hoehe: number }>> {
  const kandidaten = Array.from(inhalt.querySelectorAll<SVGSVGElement>('svg[role="img"]')).filter((s) => {
    const r = s.getBoundingClientRect();
    return r.width >= 240 && r.height >= 100 && !s.closest("[data-kachel], [data-nicht-drucken]");
  });
  const ergebnis: Array<{ titel: string; png: string; breite: number; hoehe: number }> = [];
  for (const svg of kandidaten.slice(0, 4)) {
    const bild = await svgAlsPng(svg);
    if (!bild) continue;
    const titel = svg.getAttribute("data-diagramm-titel")?.trim() || svg.closest("figure")?.querySelector("figcaption")?.textContent?.trim() || naechsteUeberschrift(svg, inhalt) || "";
    ergebnis.push({ titel, ...bild });
  }
  return ergebnis;
}
