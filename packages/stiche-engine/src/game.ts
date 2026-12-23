import { createRng, shuffle } from '@doppelkopf/core';
import { type Card, type Suit, cardId, createDeck, strength } from './cards.js';

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 6;

/**
 * Wertung eines Spiels:
 * - `genau`: Ansage getroffen 10 Punkte und 1 je Stich, sonst nichts.
 * - `stiche`: 1 Punkt je Stich, dazu 10, wenn die Ansage stimmt.
 * - `abzug`: getroffen wie `genau`, sonst 2 Punkte Abzug je Stich daneben.
 */
export type Scoring = 'genau' | 'stiche' | 'abzug';
export const SCORINGS: readonly Scoring[] = ['genau', 'stiche', 'abzug'];

export interface Rules {
  scoring: Scoring;
  /** Wer zuletzt ansagt, darf die Summe nicht auf die Zahl der Stiche bringen: Mindestens einer liegt immer daneben. */
  mustMiss: boolean;
  /** Nach dem Geben wird eine Karte aufgedeckt, ihre Farbe ist Trumpf (aus: immer ohne Trumpf). */
  trump: boolean;
  /** Revanche: Nach dem Spiel darf man dieselben Karten noch einmal verlangen, jeder mit dem Blatt seines rechten Nachbarn (fehlt: aus). */
  rematch?: boolean;
}
export const DEFAULT_RULES: Rules = { scoring: 'genau', mustMiss: true, trump: true };

export interface Play {
  seat: number;
  card: Card;
}
export interface Trick {
  plays: Play[];
  winner: number;
}

export type Action = { type: 'bid'; seat: number; tricks: number } | { type: 'play'; seat: number; card: string };

export interface GameState {
  rules: Rules;
  dealer: number;
  /** Karten je Spieler, also auch Stiche in diesem Spiel. */
  cards: number;
  phase: 'bidding' | 'playing' | 'finished';
  hands: Card[][];
  /** Aufgedeckte Karte; null, wenn ohne Trumpf gespielt wird oder alle Karten verteilt sind. */
  trumpCard: Card | null;
  bids: (number | null)[];
  won: number[];
  turn: number | null;
  current: Play[];
  tricks: Trick[];
  /** Punkte je Spieler, sobald das Spiel beendet ist. */
  scores: number[] | null;
  actions: Action[];
}

/** So viele Karten kann jeder höchstens bekommen; eine bleibt für die Trumpffarbe übrig. */
export const maxCards = (players: number): number => Math.floor(51 / players);

/** Was gegeben wird: die Hände und die aufgedeckte Karte. */
export type Deal = Pick<GameState, 'hands' | 'trumpCard'>;

/** `deal`: diese Karten statt frisch gemischter. */
export function createGame(o: { players: number; cards: number; dealer: number; rules: Rules; seed: number; deal?: Deal }): GameState {
  const { players: n, cards, dealer, rules, deal } = o;
  if (n < MIN_PLAYERS || n > MAX_PLAYERS) throw new Error(`Ungültige Spielerzahl: ${n}`);
  if (!Number.isInteger(cards) || cards < 1 || cards > maxCards(n)) throw new Error(`Ungültige Kartenzahl: ${cards}`);
  const used = deal && [...deal.hands.flat(), ...(deal.trumpCard ? [deal.trumpCard] : [])].map(cardId);
  if (used && (deal.hands.length !== n || deal.hands.some((h) => h.length !== cards) || !!deal.trumpCard !== rules.trump || new Set(used).size !== used.length || !used.every((id) => createDeck().some((c) => cardId(c) === id)))) throw new Error('Diese Karten passen nicht zum Spiel');
  const deck = shuffle(createDeck(), createRng(o.seed));
  return {
    rules,
    dealer,
    cards,
    phase: 'bidding',
    hands: deal ? deal.hands.map((h) => [...h]) : Array.from({ length: n }, (_, i) => deck.slice(i * cards, (i + 1) * cards)),
    trumpCard: deal ? deal.trumpCard : rules.trump ? deck[n * cards]! : null,
    bids: Array<null>(n).fill(null),
    won: Array<number>(n).fill(0),
    turn: (dealer + 1) % n,
    current: [],
    tricks: [],
    scores: null,
    actions: [],
  };
}

/** Die Karten, wie sie am Anfang dieses Spiels gegeben wurden. */
export const dealOf = (g: GameState): Deal => ({
  hands: g.hands.map((h, s) => [...[...g.tricks.map((t) => t.plays), g.current].flatMap((plays) => plays.filter((p) => p.seat === s).map((p) => p.card)), ...h]),
  trumpCard: g.trumpCard,
});

export const trumpOf = (g: Pick<GameState, 'trumpCard'>): Suit | null => g.trumpCard?.suit ?? null;

/** Summe der bisherigen Ansagen. */
export const bidSum = (g: Pick<GameState, 'bids'>): number => g.bids.reduce<number>((s, b) => s + (b ?? 0), 0);

/** Die eine Zahl, die der Letzte nicht ansagen darf (null: alles erlaubt). */
export function forbiddenBid(g: GameState): number | null {
  if (g.phase !== 'bidding' || !g.rules.mustMiss || g.bids.filter((b) => b === null).length !== 1) return null;
  const rest = g.cards - bidSum(g);
  return rest >= 0 ? rest : null;
}

export function legalBids(g: GameState): number[] {
  if (g.phase !== 'bidding') return [];
  const no = forbiddenBid(g);
  return Array.from({ length: g.cards + 1 }, (_, i) => i).filter((b) => b !== no);
}

/** Karten, die der Spieler am Zug legen darf: bedienen, wenn möglich; sonst jede (kein Trumpfzwang). */
export function legalPlays(g: GameState): Card[] {
  if (g.phase !== 'playing' || g.turn === null) return [];
  const hand = g.hands[g.turn]!;
  const led = g.current[0]?.card.suit;
  const follow = hand.filter((c) => c.suit === led);
  return follow.length ? follow : hand;
}

/** Stelle der Karte, die im Stich vorn liegt (null: noch keine Karte). */
export function winningIndex(plays: readonly Play[], trump: Suit | null): number | null {
  if (!plays.length) return null;
  let best = 0;
  plays.forEach(({ card }, i) => {
    const b = plays[best]!.card;
    if (card.suit === b.suit ? strength(card) > strength(b) : card.suit === trump) best = i;
  });
  return best;
}

export function scoreOf(rules: Pick<Rules, 'scoring'>, bid: number, won: number): number {
  if (bid === won) return 10 + won;
  if (rules.scoring === 'stiche') return won;
  return rules.scoring === 'abzug' ? -2 * Math.abs(bid - won) : 0;
}

export function applyAction(g: GameState, a: Action): GameState {
  if (g.turn === null || a.seat !== g.turn) throw new Error('Nicht am Zug');
  const n = g.hands.length;
  const next = (g.turn + 1) % n;
  if (a.type === 'bid') {
    if (!legalBids(g).includes(a.tricks)) throw new Error('Diese Ansage ist nicht erlaubt');
    const bids = g.bids.map((b, i) => (i === a.seat ? a.tricks : b));
    const actions: Action[] = [...g.actions, { type: 'bid', seat: a.seat, tricks: a.tricks }];
    // Nach dem Geber (er sagt zuletzt an) spielt der Spieler links von ihm aus.
    return { ...g, bids, actions, turn: next, phase: a.seat === g.dealer ? 'playing' : 'bidding' };
  }
  if (a.type !== 'play') throw new Error('Unbekannter Zug');
  const card = legalPlays(g).find((c) => cardId(c) === a.card);
  if (!card) throw new Error('Diese Karte ist nicht erlaubt');
  const hands = g.hands.map((h, i) => (i === a.seat ? h.filter((c) => c !== card) : h));
  const current = [...g.current, { seat: a.seat, card }];
  const base: GameState = { ...g, hands, current, actions: [...g.actions, { type: 'play', seat: a.seat, card: a.card }] };
  if (current.length < n) return { ...base, turn: next };
  const winner = current[winningIndex(current, trumpOf(g))!]!.seat;
  const won = g.won.map((w, i) => (i === winner ? w + 1 : w));
  const done: GameState = { ...base, current: [], tricks: [...g.tricks, { plays: current, winner }], won, turn: winner };
  if (done.tricks.length < g.cards) return done;
  return { ...done, phase: 'finished', turn: null, scores: won.map((w, i) => scoreOf(g.rules, g.bids[i]!, w)) };
}
