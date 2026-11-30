/**
 * Bezahlte bzw. lizenzierte Marktdatenquellen als Entscheidungsvorlage (Teil 2, Phase 78). Die
 * Anwendung ruft diese Quellen nicht ab. Preise der Anbieter sind überwiegend nicht öffentlich;
 * deshalb steht hier nur das Preismodell. Konkrete Kosten laut Angebot trägt der Mandant selbst
 * mit Datum ein (MarktquelleAngebot). Texte in src/i18n (marktquellen.quellen.<schluessel>).
 */
export const BEZAHLTE_QUELLEN = [
  { schluessel: "gutachterausschuss", link: "https://www.bodenrichtwerte-boris.de", preisOeffentlich: true },
  { schluessel: "mietspiegel", link: null, preisOeffentlich: true },
  { schluessel: "ivd", link: "https://ivd.net", preisOeffentlich: true },
  { schluessel: "empirica", link: "https://www.empirica-regio.de", preisOeffentlich: false },
  { schluessel: "riwis", link: "https://www.riwis.de", preisOeffentlich: false },
  { schluessel: "vdp", link: "https://www.vdpresearch.de", preisOeffentlich: false },
  { schluessel: "sprengnetter", link: "https://www.sprengnetter.de", preisOeffentlich: false },
  { schluessel: "pricehubble", link: "https://www.pricehubble.com/de/", preisOeffentlich: false },
  { schluessel: "valueag", link: "https://www.value-marktdaten.de", preisOeffentlich: false },
  { schluessel: "geomap", link: "https://geomap.immo", preisOeffentlich: false },
  { schluessel: "is24", link: "https://www.immobilienscout24.de", preisOeffentlich: false },
] as const;

export type QuellenSchluessel = (typeof BEZAHLTE_QUELLEN)[number]["schluessel"];
export const QUELLEN_SCHLUESSEL = BEZAHLTE_QUELLEN.map((q) => q.schluessel) as [QuellenSchluessel, ...QuellenSchluessel[]];
