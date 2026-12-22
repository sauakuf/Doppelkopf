/** Farben im französischen Blatt. */
export type Suit = 'kreuz' | 'pik' | 'herz' | 'karo';
/** Kartenwerte eines Doppelkopfblatts mit Neunen. */
export type Rank = 'A' | '10' | 'K' | 'D' | 'B' | '9';

export const SUITS: readonly Suit[] = ['kreuz', 'pik', 'herz', 'karo'];
export const RANKS: readonly Rank[] = ['A', '10', 'K', 'D', 'B', '9'];

/**
 * Eine Karte. Jede Karte existiert zweimal; `copy` (1 oder 2) unterscheidet
 * die beiden Exemplare, damit Karten eindeutig adressierbar sind.
 */
export interface Card {
  readonly suit: Suit;
  readonly rank: Rank;
  readonly copy: 1 | 2;
}

/** Eindeutige, stabile ID einer Karte, z. B. "kreuz-D-1". */
export type CardId = string;

export const cardId = (c: Card): CardId => `${c.suit}-${c.rank}-${c.copy}`;

export function parseCardId(id: CardId): Card {
  const [suit, rank, copy] = id.split('-');
  if (!SUITS.includes(suit as Suit) || !RANKS.includes(rank as Rank) || (copy !== '1' && copy !== '2')) {
    throw new Error(`Ungültige Karten-ID: ${id}`);
  }
  return { suit: suit as Suit, rank: rank as Rank, copy: Number(copy) as 1 | 2 };
}

export const sameCard = (a: Card, b: Card): boolean =>
  a.suit === b.suit && a.rank === b.rank && a.copy === b.copy;

/** Gleiche Farbe und gleicher Wert (Exemplar egal). */
export const sameFace = (a: Pick<Card, 'suit' | 'rank'>, b: Pick<Card, 'suit' | 'rank'>): boolean => a.suit === b.suit && a.rank === b.rank;

/** Gleiche Karten (zwei Exemplare) nur einmal. */
export const distinctFaces = (cards: readonly Card[]): Card[] => cards.filter((c, i) => cards.findIndex((d) => sameFace(c, d)) === i);

const EYES: Record<Rank, number> = { A: 11, '10': 10, K: 4, D: 3, B: 2, '9': 0 };

/** Augenwert einer Karte. */
export const eyes = (c: Card): number => EYES[c.rank];

export const sumEyes = (cards: readonly Card[]): number => cards.reduce((s, c) => s + eyes(c), 0);

/** Alle Karten in fester Reihenfolge: 48 mit Neunen, 40 ohne. */
export function createDeck(withNines = true): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      if (!withNines && rank === '9') continue;
      deck.push({ suit, rank, copy: 1 }, { suit, rank, copy: 2 });
    }
  }
  return deck;
}

const SUIT_LABEL: Record<Suit, string> = { kreuz: 'Kreuz', pik: 'Pik', herz: 'Herz', karo: 'Karo' };
const RANK_LABEL: Record<Rank, string> = { A: 'Ass', '10': '10', K: 'König', D: 'Dame', B: 'Bube', '9': '9' };
const RANK_FILE: Record<Rank, string> = { A: 'Ass', '10': '10', K: 'Koenig', D: 'Dame', B: 'Bube', '9': '9' };

/** Anzeigename, z. B. "Kreuz Dame". */
export const cardLabel = (c: Card): string => `${SUIT_LABEL[c.suit]} ${RANK_LABEL[c.rank]}`;

/** Dateiname des Kartenbilds, z. B. "Kreuz Dame 1.png". */
export const cardImageName = (c: Card): string => `${SUIT_LABEL[c.suit]} ${RANK_FILE[c.rank]} ${c.copy}.png`;
