/**
 * Selbst gezeichnete Grafik der Markenfläche: Gebäude-Silhouetten und eine steigende
 * Kennzahl-Linie. Nur `currentColor` mit Deckkraft, damit sie in jedem Design zur Seitenleiste passt.
 * Keine externen Bilder.
 */
export function MarkenBild() {
  // Gebäude: x, Breite, Höhe (Grundlinie y = 400)
  const haeuser: Array<[number, number, number]> = [
    [20, 70, 120], [95, 55, 190], [155, 80, 150], [240, 60, 240], [305, 90, 170], [400, 65, 290], [470, 85, 210], [560, 60, 260], [625, 95, 180], [725, 70, 230],
  ];
  const kurve = "M0,330 C80,320 140,300 200,290 S320,250 380,240 S500,190 560,170 S700,120 800,70";
  return (
    <svg aria-hidden viewBox="0 0 800 400" preserveAspectRatio="xMidYMax meet" className="pointer-events-none absolute inset-x-0 bottom-0 hidden h-[55%] w-full text-white lg:block">
      <defs>
        <linearGradient id="anmelde-flaeche" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity="0.18" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      
      <g fill="currentColor" fillOpacity="0.035" stroke="currentColor" strokeOpacity="0.07">
        {haeuser.map(([x, b, h]) => (
          <rect key={x} x={x} y={400 - h} width={b} height={h} />
        ))}
      </g>
      <g fill="currentColor" fillOpacity="0.05">
        {haeuser.flatMap(([x, b, h]) =>
          Array.from({ length: Math.floor((h - 20) / 30) }, (_, r) =>
            Array.from({ length: Math.floor((b - 10) / 20) }, (_, s) => <rect key={`${x}-${r}-${s}`} x={x + 10 + s * 20} y={400 - h + 15 + r * 30} width="8" height="12" />),
          ),
        )}
      </g>
      <path d={`${kurve} L800,400 L0,400Z`} fill="url(#anmelde-flaeche)" />
      <path d={kurve} fill="none" stroke="currentColor" strokeOpacity="0.4" strokeWidth="2.5" />
      {[[200, 290], [380, 240], [560, 170], [800, 70]].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="5" fill="currentColor" fillOpacity="0.6" />
      ))}
    </svg>
  );
}
