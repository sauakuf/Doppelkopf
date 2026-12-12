/** Farben im französischen Blatt, von hoch nach niedrig (Reihenfolge beim Reizen und bei den Buben). */
export type Suit = 'kreuz' | 'pik' | 'herz' | 'karo';
/** Kartenwerte eines Skatblatts. */
export type Rank = 'A' | '10' | 'K' | 'D' | 'B' | '9' | '8' | '7';

export const SUITS: readonly Suit[] = ['kreuz', 'pik', 'herz', 'karo'];
export const RANKS: readonly Rank[] = ['A', '10', 'K', 'D', 'B', '9', '8', '7'];

/** Eine Karte. Im Skatblatt gibt es jede Karte genau einmal. */
export interface Card {
  readonly suit: Suit;
  readonly rank: Rank;
}

/** Eindeutige, stabile ID einer Karte, z. B. "kreuz-B". */
export type CardId = string;

export const cardId = (c: Card): CardId => `${c.suit}-${c.rank}`;

export function parseCardId(id: CardId): Card {
  const [suit, rank, extra] = id.split('-');
  if (extra !== undefined || !SUITS.includes(suit as Suit) || !RANKS.includes(rank as Rank)) {
    throw new Error(`Ungültige Karten-ID: ${id}`);
  }
  return { suit: suit as Suit, rank: rank as Rank };
}

export const sameCard = (a: Card, b: Card): boolean => a.suit === b.suit && a.rank === b.rank;

const EYES: Record<Rank, number> = { A: 11, '10': 10, K: 4, D: 3, B: 2, '9': 0, '8': 0, '7': 0 };

/** Augenwert einer Karte. */
export const eyes = (c: Card): number => EYES[c.rank];

export const sumEyes = (cards: readonly Card[]): number => cards.reduce((s, c) => s + eyes(c), 0);

/** Alle 32 Karten in fester Reihenfolge. */
export function createDeck(): Card[] {
  return SUITS.flatMap((suit) => RANKS.map((rank) => ({ suit, rank })));
}

export const isJack = (c: Card): boolean => c.rank === 'B';

const SUIT_LABEL: Record<Suit, string> = { kreuz: 'Kreuz', pik: 'Pik', herz: 'Herz', karo: 'Karo' };
const RANK_LABEL: Record<Rank, string> = { A: 'Ass', '10': '10', K: 'König', D: 'Dame', B: 'Bube', '9': '9', '8': '8', '7': '7' };

export const suitLabel = (s: Suit): string => SUIT_LABEL[s];

/** Anzeigename, z. B. "Kreuz Bube". */
export const cardLabel = (c: Card): string => `${SUIT_LABEL[c.suit]} ${RANK_LABEL[c.rank]}`;
