"use client";

import { useState } from "react";
import { knopfKlasse } from "@/components/klassen";

/** Kopiert einen Text in die Zwischenablage (z. B. die Import-Adresse) und bestätigt es kurz. */
export function KopierenKnopf({ text, texte }: { text: string; texte: { kopieren: string; kopiert: string } }) {
  const [kopiert, setKopiert] = useState(false);
  return (
    <button
      type="button"
      className={knopfKlasse("sekundaer")}
      data-kopieren
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setKopiert(true);
          setTimeout(() => setKopiert(false), 2000);
        } catch {
          // Zwischenablage gesperrt: Die Adresse steht daneben und lässt sich von Hand markieren.
        }
      }}
    >
      <span aria-live="polite">{kopiert ? texte.kopiert : texte.kopieren}</span>
    </button>
  );
}
