/**
 * Setzt ein per `fetch` geholtes, gestreamtes Seiten-HTML so zusammen, wie der Browser es beim normalen
 * Laden täte. Große Seiten kommen in Teilstücken an: Platzhalter `<template id="P:…">` bzw. Grenzen
 * `<template id="B:…">` an der Zielstelle, die Inhalte versteckt als `id="S:…"` am Ende, dazu kleine
 * Skripte (`$RS`, `$RC`), die sie einsetzen. `DOMParser` führt keine Skripte aus, deshalb hier von Hand;
 * sonst stünden Inhalte nicht an ihrem Platz (z. B. Quellenzeile getrennt vom Wert).
 */
export function setzeTeilstueckeEin(dokument: Document): void {
  const schritte = /\$R([SC])\("([A-Z]:[0-9a-f]+)","([A-Z]:[0-9a-f]+)"/g;
  for (const skript of Array.from(dokument.querySelectorAll("script:not([src]):not([type])"))) {
    const text = skript.textContent ?? "";
    if (!text.includes("$R")) continue;
    for (const [, art, a, b] of text.matchAll(schritte)) {
      if (art === "S") ersetzePlatzhalter(dokument, b, a);
      else ersetzeGrenze(dokument, a, b);
    }
  }
}

function verschiebeKinder(von: Element, vor: Node): void {
  while (von.firstChild) vor.parentNode?.insertBefore(von.firstChild, vor);
}

/** `$RS(stueck, platz)`: Kinder des Teilstücks an die Stelle des Platzhalters. */
function ersetzePlatzhalter(dokument: Document, platzId: string, stueckId: string): void {
  const platz = dokument.getElementById(platzId);
  const stueck = dokument.getElementById(stueckId);
  if (!platz || !stueck) return;
  verschiebeKinder(stueck, platz);
  platz.remove();
  stueck.remove();
}

/** `$RC(grenze, stueck)`: Ladeanzeige zwischen Grenze und Endmarke durch das Teilstück ersetzen. */
function ersetzeGrenze(dokument: Document, grenzeId: string, stueckId: string): void {
  const grenze = dokument.getElementById(grenzeId);
  const stueck = dokument.getElementById(stueckId);
  if (!grenze || !stueck) return;
  let tiefe = 0;
  let knoten: Node | null = grenze.nextSibling;
  let ende: Node | null = null;
  while (knoten) {
    const naechster: Node | null = knoten.nextSibling;
    if (knoten.nodeType === 8) {
      const marke = (knoten as Comment).data;
      if (marke === "/$") {
        if (tiefe === 0) {
          ende = knoten;
          break;
        }
        tiefe--;
      } else if (marke === "$" || marke === "$?" || marke === "$!" || marke === "$~") tiefe++;
    }
    knoten.parentNode?.removeChild(knoten);
    knoten = naechster;
  }
  if (!ende) return;
  verschiebeKinder(stueck, ende);
  grenze.remove();
  stueck.remove();
}
