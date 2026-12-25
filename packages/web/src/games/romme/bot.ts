/** Computergegner für Rommé. Alle sehen nur die eigene Hand, die Ablage, was ausliegt und die Kartenzahl der anderen. */
import { createRng, pick, shuffle } from '@doppelkopf/core';
import { type RommeAction, type RommeState, canTake, fitsAt, topCard } from './engine';
import { type Natural, type Plan, type RCard, JOKER_POINTS, RANKS, SUITS, bestPlan, cardId, cardPoints, extendMeld, handPoints, isJoker } from './melds';

export type RommeLevel = 'leicht' | 'mittel' | 'schwer';
export const ROMME_LEVELS: readonly RommeLevel[] = ['leicht', 'mittel', 'schwer'];

/**
 * Schwer: `before` und `after` (dem Auslegen): so viele Punkte ist auf der Hand jede noch mögliche Karte wert, die aus zwei
 * Karten eine Meldung macht. `wait`: Bleiben nach dem Auslegen höchstens so viele Karten, wartet er lieber (`holdsBack`).
 */
export const ROMME_TUNING = { before: 4, after: 2, wait: 7 };

type Rng = () => number;
const minus = (cards: readonly RCard[], c: RCard) => cards.filter((x) => x !== c);

/** Die besten Meldungen; wer noch nicht ausgelegt hat, braucht dafür genug Punkte, sonst null. */
function layDown(g: RommeState, seat: number): Plan | null {
  const need = g.out[seat] ? 0 : g.rules.first;
  const plan = bestPlan(g.hands[seat]!, 1, (p) => (p.cards && p.points < need ? -Infinity : -p.rest));
  return plan.melds.length ? plan : null;
}

/** Wie gut `c` zu den übrigen Karten passt: Karten, mit denen nur noch eine zum Satz oder zur Folge fehlt. */
function company(c: Natural, rest: readonly RCard[]): number {
  let n = 0;
  for (const x of rest) {
    if (isJoker(x)) continue;
    if (x.rank === c.rank) n += x.suit === c.suit ? 0 : 1;
    else if (x.suit === c.suit) {
      const [a, b] = [RANKS.indexOf(x.rank), RANKS.indexOf(c.rank)];
      // Das Ass liegt auch hinter dem König.
      const d = Math.min(Math.abs(a - b), ...(a === 0 ? [13 - b] : b === 0 ? [13 - a] : []));
      if (d <= 2) n += d === 1 ? 1.2 : 0.8;
    }
  }
  return n;
}

/** So oft gibt es jede Karte noch, die `seat` nicht gesehen hat. */
function unseen(g: RommeState, seat: number): (suit: string, rank: string) => number {
  const seen = new Map<string, number>();
  for (const c of [...g.hands[seat]!, ...g.discard, ...g.melds.flatMap((m) => m.cards)]) seen.set(`${c.suit}-${c.rank}`, (seen.get(`${c.suit}-${c.rank}`) ?? 0) + 1);
  return (suit, rank) => 2 - (seen.get(`${suit}-${rank}`) ?? 0);
}

/** Wie viele ungesehene Karten machen aus `c` und einer der übrigen Karten eine Meldung? */
function chances(c: Natural, rest: readonly RCard[], left: (suit: string, rank: string) => number): number {
  let n = 0;
  const at = (p: number) => (p < 1 || p > 14 ? 0 : left(c.suit, RANKS[(p - 1) % 13]!));
  const mine = RANKS.indexOf(c.rank) + 1;
  for (const x of rest) {
    if (isJoker(x)) continue;
    if (x.rank === c.rank) {
      if (x.suit !== c.suit) for (const s of SUITS) if (s !== c.suit && s !== x.suit) n += left(s, c.rank);
      continue;
    }
    if (x.suit !== c.suit) continue;
    const other = RANKS.indexOf(x.rank) + 1;
    for (const p of mine === 1 ? [1, 14] : [mine])
      for (const q of other === 1 ? [1, 14] : [other]) {
        if (Math.abs(p - q) === 1) n += at(Math.min(p, q) - 1) + at(Math.max(p, q) + 1);
        if (Math.abs(p - q) === 2) n += at((p + q) / 2);
      }
  }
  return n;
}

function throwAway(g: RommeState, seat: number, level: RommeLevel, rng: Rng): RCard {
  const hand = g.hands[seat]!;
  // Fertige Meldungen bleiben zusammen, Joker behält man, solange es geht.
  const allowed = hand.length > 1 ? hand.filter((c) => cardId(c) !== g.taken) : hand;
  const real = (cards: readonly RCard[]) => shuffle(cards.filter((c): c is Natural => !isJoker(c) && allowed.includes(c)), rng);
  const { rest } = bestPlan(hand);
  const loose = real(rest).length ? real(rest) : real(hand);
  if (!loose.length) return allowed[0]!;
  if (level === 'leicht') return rng() < 0.3 ? pick(loose, rng) : best(loose, cardPoints);
  if (level === 'mittel') return best(loose, (c) => cardPoints(c) - 8 * company(c, minus(rest, c)));
  const left = unseen(g, seat);
  const worth = g.out[seat] ? ROMME_TUNING.after : ROMME_TUNING.before;
  return best(loose, (c) => cardPoints(c) - worth * chances(c, minus(rest, c), left));
}

const best = <T>(items: readonly T[], value: (x: T) => number): T => items.map((x) => [value(x), x] as const).reduce((a, b) => (b[0] > a[0] ? b : a))[1];

/** Lohnt sich die oberste Karte der Ablage: Sie macht mit der Hand eine Meldung fertig oder ist ein Joker. */
function wantsTop(g: RommeState, seat: number): boolean {
  const top = topCard(g)!;
  if (isJoker(top)) return true;
  const hand = g.hands[seat]!;
  return handPoints(bestPlan([...hand, top]).rest) < handPoints(bestPlan(hand, 0).rest);
}

/** Karte gegen einen Joker tauschen, wenn man ihn gleich brauchen kann, sonst anlegen, die teuerste zuerst. */
function useTable(g: RommeState, seat: number): RommeAction | null {
  const hand = g.hands[seat]!;
  const moves = [...hand].sort((a, b) => cardPoints(b) - cardPoints(a)).flatMap((card) => g.melds.flatMap((_, i) => fitsAt(g, seat, i, card).map((move) => ({ card, move }))));
  const rest = handPoints(bestPlan(hand).rest);
  for (const { card, move } of moves) {
    if (move.type !== 'swap') return move;
    const joker: RCard = { suit: 'joker', rank: '0' };
    const goes = hand.length > 1 && g.melds.some((m) => extendMeld(m, joker, 'low') || extendMeld(m, joker, 'high'));
    if (goes || handPoints(bestPlan([...minus(hand, card), joker]).rest) < Math.min(rest, JOKER_POINTS)) return move;
  }
  return null;
}

/**
 * Noch nicht auslegen, sondern auf „alles in einem Zug“ warten (dann zählt es doppelt): wenn nach dem Auslegen nur wenig
 * übrig bliebe und noch niemand kurz vor dem Ende steht. Mit mehr Gegnern ist er vorsichtiger.
 */
function holdsBack(g: RommeState, seat: number, plan: Plan): boolean {
  if (!g.rules.handDouble || g.out[seat] || plan.rest.length < 2 || plan.rest.length > ROMME_TUNING.wait) return false;
  return g.hands.every((h, i) => i === seat || h.length > g.hands.length);
}

/** Zug des Computers auf Platz `seat`, oder null, wenn er nicht dran ist. */
export function rommeBotAction(g: RommeState, seat: number, level: RommeLevel, rng: Rng = Math.random): RommeAction | null {
  if (g.turn !== seat) return null;
  if (!g.drawn) return { type: 'draw', seat, from: canTake(g, seat) && level !== 'leicht' && wantsTop(g, seat) ? 'discard' : 'stock' };
  const plan = layDown(g, seat);
  if (plan && !(level === 'schwer' && holdsBack(g, seat, plan))) return { type: 'meld', seat, melds: plan.melds.map((m) => m.cards.map(cardId)) };
  const move = g.out[seat] && (level !== 'leicht' || rng() < 0.6) ? useTable(g, seat) : null;
  return move ?? { type: 'discard', seat, card: cardId(throwAway(g, seat, level, rng)) };
}

/** Zug mit festem Zufall je Stand, damit derselbe Tisch dieselben Züge ergibt. */
export const rommeBotMove = (g: RommeState, seat: number, level: RommeLevel, seed: number): RommeAction | null => rommeBotAction(g, seat, level, createRng(seed + g.moves * 7919 + seat));
