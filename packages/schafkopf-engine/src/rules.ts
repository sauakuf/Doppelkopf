import { type Card, type Rank, eyes, sameCard } from '@doppelkopf/skat-engine';
import { type Contract, type GameState, type RuleSet, type SkSuit, CALL_SUITS, SK_SUITS } from './types.js';

/** Welche Karten Trumpf sind: Farbe (mit allen Obern und Untern), nur Unter (Wenz) oder nur Ober (Geier). */
export type TrumpMode = SkSuit | 'wenz' | 'geier';

const RANK_ORDER: readonly Rank[] = ['A', '10', 'K', 'D', 'B', '9', '8', '7'];

/** Rufspiel und Ramsch haben Herz als Trumpf; vor der Ansage gilt dieselbe Ordnung (Sortierung der Hand). */
export function modeOf(c: Contract | null): TrumpMode {
  if (!c || c.type === 'ruf') return 'herz';
  return c.type === 'solo' ? c.suit : c.type;
}

export function isTrump(c: Card, mode: TrumpMode): boolean {
  if (mode === 'wenz') return c.rank === 'B';
  if (mode === 'geier') return c.rank === 'D';
  return c.rank === 'D' || c.rank === 'B' || c.suit === mode;
}

/** Die Farbe, die man bedienen muss: Trumpf zählt als eigene Farbe. */
export const followSuit = (c: Card, mode: TrumpMode): SkSuit | 'trumpf' => (isTrump(c, mode) ? 'trumpf' : (c.suit as SkSuit));

/** Rang innerhalb von Trumpf bzw. der Farbe; höher sticht. */
export function power(c: Card, mode: TrumpMode): number {
  const plain = RANK_ORDER.length - RANK_ORDER.indexOf(c.rank);
  if (!isTrump(c, mode)) return plain;
  const suit = SK_SUITS.length - SK_SUITS.indexOf(c.suit as SkSuit);
  if (c.rank === 'D' && mode !== 'wenz') return 200 + suit;
  if (c.rank === 'B' && mode !== 'geier') return 100 + suit;
  return plain;
}

/** Alle Trümpfe von hoch nach niedrig. */
export function trumpsOf(mode: TrumpMode): Card[] {
  return SK_SUITS.flatMap((suit) => RANK_ORDER.map((rank) => ({ suit, rank }) as Card))
    .filter((c) => isTrump(c, mode))
    .sort((a, b) => power(b, mode) - power(a, mode));
}

/** Stelle der Karte, die den Stich bekommt. */
export function winningIndex(cards: readonly Card[], mode: TrumpMode): number {
  let best = 0;
  for (let i = 1; i < cards.length; i++) {
    const s = followSuit(cards[i]!, mode);
    const b = followSuit(cards[best]!, mode);
    if (s === b ? power(cards[i]!, mode) > power(cards[best]!, mode) : s === 'trumpf') best = i;
  }
  return best;
}

/** Hand sortiert: Trumpf von hoch nach niedrig, dann die Farben. */
export function sortHand(cards: readonly Card[], mode: TrumpMode): Card[] {
  const group = (c: Card) => (isTrump(c, mode) ? -1 : SK_SUITS.indexOf(c.suit as SkSuit));
  return cards.slice().sort((a, b) => group(a) - group(b) || power(b, mode) - power(a, mode));
}

/** Das gerufene Ass, oder null, wenn kein Rufspiel läuft. */
export const calledAce = (c: Contract | null): Card | null => (c?.type === 'ruf' ? { suit: c.suit, rank: 'A' } : null);

/** Farben, deren Ass man mit dieser Hand rufen darf: das Ass fehlt, aber eine andere Karte der Farbe (kein Trumpf) ist da. */
export function callableSuits(hand: readonly Card[]): SkSuit[] {
  return CALL_SUITS.filter((s) => {
    const own = hand.filter((c) => c.suit === s && !isTrump(c, 'herz'));
    return own.length > 0 && !own.some((c) => c.rank === 'A');
  });
}

/** Rang der Ansagen: Solo Tout > Wenz Tout > Geier Tout > Solo > Wenz > Geier > Rufspiel. */
export function contractRank(c: Contract): number {
  if (c.type === 'ruf') return 1;
  return { geier: 2, wenz: 3, solo: 4 }[c.type] + (c.tout ? 3 : 0);
}

/** Alle Spiele, die man mit dieser Hand ansagen darf und die `current` überbieten. */
export function legalContracts(hand: readonly Card[], rules: RuleSet, current: Contract | null): Contract[] {
  const plain: Contract[] = [
    { type: 'wenz' },
    ...(rules.geier ? [{ type: 'geier' } as const] : []),
    ...SK_SUITS.map((suit) => ({ type: 'solo', suit }) as const),
  ];
  const all: Contract[] = [...callableSuits(hand).map((suit) => ({ type: 'ruf', suit }) as const), ...plain, ...plain.map((c) => ({ ...c, tout: true }) as Contract)];
  return current ? all.filter((c) => contractRank(c) > contractRank(current)) : all;
}

export const sameContract = (a: Contract, b: Contract): boolean =>
  a.type === b.type && ('suit' in a ? a.suit : null) === ('suit' in b ? b.suit : null) && ('tout' in a && !!a.tout) === ('tout' in b && !!b.tout);

/**
 * Karten, die der Spieler am Zug legen darf. Bedienpflicht wie üblich; im Rufspiel dazu die Regeln fürs gerufene Ass:
 * Wird die Ruffarbe angespielt, muss es fallen. Sein Besitzer spielt die Ruffarbe sonst nur mit dem Ass an, außer er
 * hat mindestens vier Karten davon („davonlaufen“). Vorher darf er es nicht abwerfen.
 */
export function legalCards(hand: readonly Card[], led: Card | null, contract: Contract | null, called: boolean): Card[] {
  const mode = modeOf(contract);
  const ace = calledAce(contract);
  const bound = ace && !called && hand.some((c) => sameCard(c, ace)) ? ace : null;
  const inCalled = (c: Card) => followSuit(c, mode) === ace?.suit;
  if (!led) {
    if (!bound || hand.filter(inCalled).length >= 4) return hand.slice();
    return hand.filter((c) => !inCalled(c) || sameCard(c, bound));
  }
  const suit = followSuit(led, mode);
  const same = hand.filter((c) => followSuit(c, mode) === suit);
  if (bound && suit === bound.suit) return [bound];
  if (same.length > 0) return same;
  const free = bound ? hand.filter((c) => !sameCard(c, bound)) : hand.slice();
  return free.length > 0 ? free : hand.slice();
}

export const sumEyes = (cards: readonly Card[]): number => cards.reduce((s, c) => s + eyes(c), 0);

/**
 * Partner im Rufspiel, soweit Sitz `viewer` ihn kennt: Er hat das Ass selbst, oder es ist schon gefallen.
 * `viewer` null: nur, was am Tisch offen ist.
 */
export function knownPartner(g: GameState, viewer: number | null): number | null {
  const ace = calledAce(g.contract);
  if (!ace) return null;
  const open = [...g.tricks, ...(g.currentTrick ? [g.currentTrick] : [])].flatMap((t) => t.plays).find((p) => sameCard(p.card, ace));
  if (open) return open.seat;
  if (g.phase === 'finished') return g.result?.partner ?? null;
  return viewer !== null && viewer >= 0 && g.hands[viewer]!.some((c) => sameCard(c, ace)) ? viewer : null;
}
