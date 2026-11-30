/** Investor sichtbar: bei vollem Datenumfang alle, sonst nur mit einer Beteiligung an einer sichtbaren Gesellschaft. */
export function investorFilter(gesellschaftIds: string[] | "alle") {
  return gesellschaftIds === "alle" ? {} : { beteiligungen: { some: { gesellschaftId: { in: gesellschaftIds } } } };
}
