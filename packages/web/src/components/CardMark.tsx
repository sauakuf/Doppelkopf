import { type Card } from '@doppelkopf/engine';

const SYMBOL = { kreuz: '♣', pik: '♠', herz: '♥', karo: '♦' } as const;
const RANK = { A: 'A', '10': '10', K: 'K', D: 'D', B: 'B', '9': '9' } as const;

/**
 * Farbzeichen in der Kartenecke (Einstellung „Farbzeichen auf den Karten“): großes Symbol und Wert,
 * damit sich die Farben über die Form unterscheiden lassen, nicht nur über die Farbe. Für Bildschirmleser unsichtbar,
 * dort trägt die Karte ihren Namen.
 */
export function CardMark({ card }: { card: Card }) {
  return (
    <i className={`mark ${card.suit}`} aria-hidden="true">
      <b>{SYMBOL[card.suit]}</b>
      {RANK[card.rank]}
    </i>
  );
}
