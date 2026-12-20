import { type Card, type Rank, type Suit, SUITS, SUITS6, isJack, sameCard } from './cards.js';
import { NORMAL_FORMAT, type SkatFormat } from './format.js';
import type { Declaration, GameKind } from './types.js';

/** Grundwerte (ISkO 4.1), dazu Voll 13 und Leer 8 für Skat zu fünft. */
export const BASE_VALUE: Record<Suit | 'grand', number> = { leer: 8, karo: 9, herz: 10, pik: 11, kreuz: 12, voll: 13, grand: 24 };

/** Festwerte der Nullspiele (ISkO 4.2). */
export function nullValue(d: Pick<Declaration, 'hand' | 'ouvert'>): number {
  if (d.ouvert) return d.hand ? 59 : 46;
  return d.hand ? 35 : 23;
}

function makeBidValues(suits: readonly Suit[]): number[] {
  // Höchste Stufe: alle Buben und Farbkarten als Spitzen, Spiel, Hand, Schneider, angesagt, Schwarz, angesagt, ouvert.
  const maxSuit = suits.length + 7 + 7;
  const maxGrand = suits.length + 7;
  const values = new Set<number>([23, 35, 46, 59]);
  for (const s of suits) for (let m = 2; m <= maxSuit; m++) values.add(BASE_VALUE[s] * m);
  for (let m = 2; m <= maxGrand; m++) values.add(BASE_VALUE.grand * m);
  const min = Math.min(...suits.map((s) => BASE_VALUE[s] * 2));
  return [...values].filter((v) => v >= min).sort((a, b) => a - b);
}

/** Alle möglichen Reizwerte, aufsteigend: 18, 20, 22, 23, 24, 27, 30 … 264. */
export const BID_VALUES: readonly number[] = makeBidValues(SUITS);
const BID_VALUES6: readonly number[] = makeBidValues(SUITS6);

/** Reizwerte eines Formats (mit sechs Farben ab 16). */
export const bidValuesOf = (f: SkatFormat = NORMAL_FORMAT): readonly number[] => (f.suits.length === 6 ? BID_VALUES6 : BID_VALUES);
/** Kleinster Reizwert (18, mit sechs Farben 16). */
export const minBidOf = (f: SkatFormat = NORMAL_FORMAT): number => bidValuesOf(f)[0]!;

export const nextBidValue = (current: number, f: SkatFormat = NORMAL_FORMAT): number | null => bidValuesOf(f).find((v) => v > current) ?? null;

/** Spielfarbe einer Karte: 'trumpf' oder ihre Farbe. */
export type PlaySuit = Suit | 'trumpf';

const JACK_ORDER: readonly Suit[] = SUITS6; // (Voll,) Kreuz, Pik, Herz, Karo(, Leer)
const PLAIN_ORDER: readonly Rank[] = ['A', '10', 'K', 'D', '9', '8', '7'];
const NULL_ORDER: readonly Rank[] = ['A', 'K', 'D', 'B', '10', '9', '8', '7'];

export function isTrump(card: Card, kind: GameKind): boolean {
  if (kind === 'null') return false;
  if (isJack(card)) return true;
  return card.suit === kind;
}

export const playSuit = (card: Card, kind: GameKind): PlaySuit => (isTrump(card, kind) ? 'trumpf' : card.suit);

/** Trümpfe von hoch nach niedrig (Buben der Farben im Blatt). */
export function trumpOrder(kind: GameKind, suits: readonly Suit[] = SUITS): Card[] {
  if (kind === 'null') return [];
  const jacks = JACK_ORDER.filter((s) => suits.includes(s)).map((suit) => ({ suit, rank: 'B' as Rank }));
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
export function matadors(cards: readonly Card[], kind: Suit | 'grand', suits: readonly Suit[] = SUITS): number {
  const order = trumpOrder(kind, suits);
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
    return ps === 'trumpf' ? -1 : SUITS6.indexOf(ps);
  };
  return hand.slice().sort((a, b) => suitRank(a) - suitRank(b) || strength(b, k) - strength(a, k));
}
