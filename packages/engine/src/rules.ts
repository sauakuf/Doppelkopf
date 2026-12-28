import { type Card, type Rank, type Suit, SUITS, eyes, sameFace } from './cards.js';

/**
 * Soloarten.
 * - normal: "Solo" mit denselben Trümpfen wie im Normalspiel; nur hier gelten Schweine
 * - karo/herz/pik/kreuz: Farbsolo (Trumpfsolo) mit Dullen, Damen und Buben (DDV TSR 2.3.5)
 * - rein-*: reines Farbsolo, nur die Karten der Farbe sind Trumpf
 * - damen/buben/buben-damen/koehler: Bilder-Soli (Köhler = Könige, Damen, Buben)
 * - fleischlos: keine Trümpfe
 * - asse/zehnen/koenige/neunen: nur die vier Karten dieses Werts sind Trumpf
 */
export type SoloKind =
  | 'normal'
  | 'karo' | 'herz' | 'pik' | 'kreuz'
  | 'rein-karo' | 'rein-herz' | 'rein-pik' | 'rein-kreuz'
  | 'damen' | 'buben' | 'buben-damen' | 'koehler'
  | 'fleischlos'
  | 'asse' | 'zehnen' | 'koenige' | 'neunen';

export const SOLO_KINDS: readonly SoloKind[] = [
  'normal',
  'karo', 'herz', 'pik', 'kreuz',
  'rein-karo', 'rein-herz', 'rein-pik', 'rein-kreuz',
  'damen', 'buben', 'buben-damen', 'koehler',
  'fleischlos',
  'asse', 'zehnen', 'koenige', 'neunen',
];

/** Bestimmt, welche Karten Trumpf sind. Normalspiel, Hochzeit und Armut nutzen das Schema "karo". */
export type TrumpScheme = SoloKind;

/** "Farbe" im Sinne der Bedienpflicht: Trumpf oder eine Fehlfarbe. */
export type PlaySuit = Suit | 'trumpf';

export interface Face {
  suit: Suit;
  rank: Rank;
}

const face = (suit: Suit, rank: Rank): Face => ({ suit, rank });
const allOfRank = (rank: Rank) => SUITS.map((s) => face(s, rank));
const QUEENS = allOfRank('D');
const JACKS = allOfRank('B');
const DULLE = face('herz', '10');

function suitTrumps(suit: Suit): Face[] {
  const ranks: Rank[] = suit === 'herz' ? ['A', 'K', '9'] : ['A', '10', 'K', '9'];
  return [DULLE, ...QUEENS, ...JACKS, ...ranks.map((r) => face(suit, r))];
}

const pureSuit = (suit: Suit): Face[] => (['A', '10', 'K', 'D', 'B', '9'] as Rank[]).map((r) => face(suit, r));

/** Trümpfe je Schema, von hoch nach niedrig. */
const TRUMP_ORDER: Record<TrumpScheme, Face[]> = {
  normal: suitTrumps('karo'),
  karo: suitTrumps('karo'),
  herz: suitTrumps('herz'),
  pik: suitTrumps('pik'),
  kreuz: suitTrumps('kreuz'),
  'rein-karo': pureSuit('karo'),
  'rein-herz': pureSuit('herz'),
  'rein-pik': pureSuit('pik'),
  'rein-kreuz': pureSuit('kreuz'),
  damen: QUEENS,
  buben: JACKS,
  'buben-damen': [...QUEENS, ...JACKS],
  koehler: [...allOfRank('K'), ...QUEENS, ...JACKS],
  fleischlos: [],
  asse: allOfRank('A'),
  zehnen: allOfRank('10'),
  koenige: allOfRank('K'),
  neunen: allOfRank('9'),
};

/** Rangfolge in Fehlfarben, von hoch nach niedrig (Trümpfe werden herausgefiltert). */
const SIDE_ORDER: Rank[] = ['A', '10', 'K', 'D', 'B', '9'];

export function trumpOrder(scheme: TrumpScheme): readonly Face[] {
  return TRUMP_ORDER[scheme];
}

/** Position in der Trumpfreihenfolge (0 = höchster), oder -1 wenn kein Trumpf. */
export function trumpIndex(card: Card, scheme: TrumpScheme): number {
  return TRUMP_INDEX[scheme]![card.suit]![card.rank] ?? -1;
}

/** Nachschlagetabelle zu TRUMP_ORDER: Schema → Farbe → Rang → Index (die Probespiele rufen das sehr oft auf). */
const TRUMP_INDEX: Record<string, Record<string, Record<string, number>>> = {};
for (const [scheme, order] of Object.entries(TRUMP_ORDER)) {
  const bySuit: Record<string, Record<string, number>> = { kreuz: {}, pik: {}, herz: {}, karo: {} };
  order.forEach((t, i) => {
    bySuit[t.suit]![t.rank] = i;
  });
  TRUMP_INDEX[scheme] = bySuit;
}

export const isTrump = (card: Card, scheme: TrumpScheme): boolean => trumpIndex(card, scheme) >= 0;

export const playSuit = (card: Card, scheme: TrumpScheme): PlaySuit => (isTrump(card, scheme) ? 'trumpf' : card.suit);

/** Platz unter den Schweinen, oder -1. */
function promotedIndex(card: Card, promoted: readonly Face[]): number {
  for (let i = 0; i < promoted.length; i++) if (sameFace(promoted[i]!, card)) return i;
  return -1;
}
const NOT_PROMOTED: readonly Face[] = [];

export interface TrickOptions {
  /** Hausregel: Die zweite Herz 10 (Dulle) sticht die erste. */
  secondDulleBeatsFirst?: boolean;
  /**
   * Trümpfe, die über alle anderen gestellt werden (Schweine), von hoch nach niedrig.
   * Sie müssen im Schema bereits Trumpf sein.
   */
  promoted?: readonly Face[];
}

/** Die Herz 10 als höchster regulärer Trumpf. */
const isDulle = (c: Card, scheme: TrumpScheme) => c.suit === 'herz' && c.rank === '10' && trumpIndex(c, scheme) === 0;

/**
 * Stärke einer Karte relativ zur ausgespielten Farbe. Höher ist besser.
 * Karten, die weder Trumpf noch die ausgespielte Farbe sind, haben Stärke -1.
 */
function strength(card: Card, led: PlaySuit, scheme: TrumpScheme, promoted: readonly Face[]): number {
  const pi = promotedIndex(card, promoted);
  if (pi >= 0) return 2000 - pi;
  const ti = trumpIndex(card, scheme);
  if (ti >= 0) return 1000 - ti;
  if (card.suit !== led) return -1;
  return 100 - SIDE_ORDER.indexOf(card.rank);
}

/** Stärke einer Karte unabhängig vom Stich (höher ist stärker): Schweine ab 1990, Trümpfe bis 1000, Fehl nach Augen. */
export function cardPower(card: Card, scheme: TrumpScheme, promoted: readonly Face[]): number {
  const pi = promotedIndex(card, promoted);
  if (pi >= 0) return 2000 - pi;
  const ti = trumpIndex(card, scheme);
  return ti >= 0 ? 1000 - ti : eyes(card);
}

/**
 * Index der Karte, die den Stich gewinnt. Bei zwei gleichen Karten gewinnt
 * die zuerst gespielte (TSR 5.3.3), außer bei der Hausregel "zweite Dulle sticht die erste".
 */
export function trickWinnerIndex(cards: readonly Card[], scheme: TrumpScheme, options: TrickOptions = {}): number {
  if (cards.length === 0) throw new Error('Leerer Stich');
  const promoted = options.promoted ?? NOT_PROMOTED;
  const led = playSuit(cards[0]!, scheme);
  let best = 0;
  let bestStrength = strength(cards[0]!, led, scheme, promoted);
  for (let i = 1; i < cards.length; i++) {
    const s = strength(cards[i]!, led, scheme, promoted);
    const dulleOverDulle = !!options.secondDulleBeatsFirst && s === bestStrength && isDulle(cards[i]!, scheme);
    if (s > bestStrength || dulleOverDulle) {
      best = i;
      bestStrength = s;
    }
  }
  return best;
}

/** Karten, die gemäß Bedienpflicht (TSR 5.2) gespielt werden dürfen. */
export function legalCards(hand: readonly Card[], trickSoFar: readonly Card[], scheme: TrumpScheme): Card[] {
  if (trickSoFar.length === 0) return hand.slice();
  const led = playSuit(trickSoFar[0]!, scheme);
  const following = hand.filter((c) => playSuit(c, scheme) === led);
  return following.length > 0 ? following : hand.slice();
}

/** Sortiert eine Hand für die Anzeige: Schweine, dann Trümpfe (hoch nach niedrig), dann Fehlfarben. */
export function sortHand(hand: readonly Card[], scheme: TrumpScheme, promoted: readonly Face[] = []): Card[] {
  const suitOrder: Suit[] = ['kreuz', 'pik', 'herz', 'karo'];
  const key = (c: Card) => {
    const pi = promotedIndex(c, promoted);
    if (pi >= 0) return -100 + pi;
    const ti = trumpIndex(c, scheme);
    if (ti >= 0) return ti;
    return 100 + suitOrder.indexOf(c.suit) * 10 + SIDE_ORDER.indexOf(c.rank);
  };
  return hand.slice().sort((a, b) => key(a) - key(b) || a.copy - b.copy);
}

export const isKreuzDame = (c: Card) => c.suit === 'kreuz' && c.rank === 'D';
export const isPikDame = (c: Card) => c.suit === 'pik' && c.rank === 'D';
export const isKaroAss = (c: Card) => c.suit === 'karo' && c.rank === 'A';
export const isKreuzBube = (c: Card) => c.suit === 'kreuz' && c.rank === 'B';
