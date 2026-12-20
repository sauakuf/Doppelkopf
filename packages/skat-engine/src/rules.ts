import { type Card, type Rank, type Suit, SUITS, isJack, sameCard } from './cards.js';
import type { Declaration, GameKind } from './types.js';

/** Grundwerte (ISkO 4.1). */
export const BASE_VALUE: Record<Suit | 'grand', number> = { karo: 9, herz: 10, pik: 11, kreuz: 12, grand: 24 };

/** Festwerte der Nullspiele (ISkO 4.2). */
export function nullValue(d: Pick<Declaration, 'hand' | 'ouvert'>): number {
  if (d.ouvert) return d.hand ? 59 : 46;
  return d.hand ? 35 : 23;
}

/** Alle möglichen Reizwerte, aufsteigend: 18, 20, 22, 23, 24, 27, 30 … 264. */
export const BID_VALUES: readonly number[] = (() => {
  const values = new Set<number>([23, 35, 46, 59]);
  for (const s of SUITS) for (let m = 2; m <= 18; m++) values.add(BASE_VALUE[s] * m);
  for (let m = 2; m <= 11; m++) values.add(BASE_VALUE.grand * m);
  return [...values].filter((v) => v >= 18).sort((a, b) => a - b);
})();

export const nextBidValue = (current: number): number | null => BID_VALUES.find((v) => v > current) ?? null;

/** Spielfarbe einer Karte: 'trumpf' oder ihre Farbe. */
export type PlaySuit = Suit | 'trumpf';

const JACK_ORDER: readonly Suit[] = SUITS; // Kreuz, Pik, Herz, Karo
const PLAIN_ORDER: readonly Rank[] = ['A', '10', 'K', 'D', '9', '8', '7'];
const NULL_ORDER: readonly Rank[] = ['A', 'K', 'D', 'B', '10', '9', '8', '7'];

export function isTrump(card: Card, kind: GameKind): boolean {
  if (kind === 'null') return false;
  if (isJack(card)) return true;
  return card.suit === kind;
}

export const playSuit = (card: Card, kind: GameKind): PlaySuit => (isTrump(card, kind) ? 'trumpf' : card.suit);

/** Trümpfe von hoch nach niedrig. */
export function trumpOrder(kind: GameKind): Card[] {
  if (kind === 'null') return [];
  const jacks = JACK_ORDER.map((suit) => ({ suit, rank: 'B' as Rank }));
  if (kind === 'grand' || kind === 'ramsch') return jacks;
  return [...jacks, ...PLAIN_ORDER.map((rank) => ({ suit: kind, rank }))];
}

/** Stärke einer Karte innerhalb ihrer Spielfarbe: höher ist besser. */
export function strength(card: Card, kind: GameKind): number {
  if (kind === 'null') return NULL_ORDER.length - NULL_ORDER.indexOf(card.rank);
  if (isJack(card)) return 100 - JACK_ORDER.indexOf(card.suit);
  return PLAIN_ORDER.length - PLAIN_ORDER.indexOf(card.rank);
}

/** Index der Karte, die den (auch unvollständigen) Stich gewinnt. */
export function trickWinnerIndex(cards: readonly Card[], kind: GameKind): number {
  let best = 0;
  for (let i = 1; i < cards.length; i++) {
    const c = cards[i]!;
    const b = cards[best]!;
    const cs = playSuit(c, kind);
    const bs = playSuit(b, kind);
    if (cs === bs ? strength(c, kind) > strength(b, kind) : cs === 'trumpf') best = i;
  }
  return best;
}

/** Erlaubte Karten: Farbe bzw. Trumpf bedienen, sonst beliebig. */
export function legalCards(hand: readonly Card[], trickSoFar: readonly Card[], kind: GameKind): Card[] {
  const lead = trickSoFar[0];
  if (!lead) return hand.slice();
  const suit = playSuit(lead, kind);
  const follow = hand.filter((c) => playSuit(c, kind) === suit);
  return follow.length > 0 ? follow : hand.slice();
}

/**
 * Spitzen (Matadore) eines Farbspiels oder Grands aus den 12 Karten des Alleinspielers:
 * positiv "mit n", negativ "ohne n".
 */
export function matadors(cards: readonly Card[], kind: Suit | 'grand'): number {
  const order = trumpOrder(kind);
  const has = (c: Card) => cards.some((x) => sameCard(x, c));
  const withTop = has(order[0]!);
  let n = 0;
  while (n < order.length && has(order[n]!) === withTop) n++;
  return withTop ? n : -n;
}

/** Sortiert eine Hand für die Anzeige: Trümpfe zuerst, dann Farben in Reizfolge. */
export function sortHand(hand: readonly Card[], kind: GameKind | null): Card[] {
  const k: GameKind = kind ?? 'grand';
  const suitRank = (c: Card) => {
    const ps = playSuit(c, k);
    return ps === 'trumpf' ? -1 : SUITS.indexOf(ps);
  };
  return hand.slice().sort((a, b) => suitRank(a) - suitRank(b) || strength(b, k) - strength(a, k));
}
