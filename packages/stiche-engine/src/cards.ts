export type Suit = 'kreuz' | 'pik' | 'herz' | 'karo';
export type Rank = 'A' | 'K' | 'D' | 'B' | '10' | '9' | '8' | '7' | '6' | '5' | '4' | '3' | '2';

export const SUITS: readonly Suit[] = ['kreuz', 'pik', 'herz', 'karo'];
/** Von hoch nach niedrig. */
export const RANKS: readonly Rank[] = ['A', 'K', 'D', 'B', '10', '9', '8', '7', '6', '5', '4', '3', '2'];

/** Eine Karte aus dem Blatt mit 52 Karten; jede gibt es genau einmal. */
export interface Card {
  readonly suit: Suit;
  readonly rank: Rank;
}

/** Eindeutige ID, z. B. "kreuz-B" (zugleich der Name des Kartenbilds). */
export const cardId = (c: Card): string => `${c.suit}-${c.rank}`;
export const sameCard = (a: Card, b: Card): boolean => a.suit === b.suit && a.rank === b.rank;
export const createDeck = (): Card[] => SUITS.flatMap((suit) => RANKS.map((rank) => ({ suit, rank })));

/** 12 für das Ass bis 0 für die Zwei. */
export const strength = (c: Card): number => RANKS.length - 1 - RANKS.indexOf(c.rank);

const SUIT_LABEL: Record<Suit, string> = { kreuz: 'Kreuz', pik: 'Pik', herz: 'Herz', karo: 'Karo' };
const RANK_LABEL: Partial<Record<Rank, string>> = { A: 'Ass', K: 'König', D: 'Dame', B: 'Bube' };
export const suitLabel = (s: Suit): string => SUIT_LABEL[s];
export const cardLabel = (c: Card): string => `${SUIT_LABEL[c.suit]} ${RANK_LABEL[c.rank] ?? c.rank}`;

/** Hand zum Anzeigen: Trumpf links, dann Farben abwechselnd schwarz und rot, je Farbe hoch nach niedrig. */
export function sortHand(hand: readonly Card[], trump: Suit | null): Card[] {
  const order: Suit[] = ['kreuz', 'herz', 'pik', 'karo'];
  const at = (s: Suit) => (s === trump ? -1 : order.indexOf(s));
  return [...hand].sort((a, b) => at(a.suit) - at(b.suit) || strength(b) - strength(a));
}
