/**
 * Computer für Dog. Alle Stufen kennen nur, was am Tisch offen liegt, und die eigene Hand.
 * Leicht zieht zufällig, Mittel nimmt den Zug mit dem besten Brett, Schwer spielt die besten Züge bis nach dem
 * eigenen nächsten Zug mit gemischten fremden Karten durch.
 */
import { shuffle } from '@doppelkopf/skat-engine';
import { cardId, fullDeck } from '../romme/melds';
import {
  type Action,
  type DogState,
  HOME,
  JOKERS,
  type Level,
  applyAction,
  boardAfter,
  goalsOf,
  isDone,
  isStarter,
  legalActions,
  partnerOf,
  rankOf,
  startOf,
  toStart,
  trackLength,
} from './engine';

export const DOG_TUNING = { candidates: 6, samples: 8 };

/** Wert einer Figur: im Zwinger 0, auf der Bahn der zurückgelegte Weg, im Ziel am meisten, hinten zuerst. */
function pawnValue(pawns: readonly number[][], seat: number, pos: number): number {
  const n = pawns.length;
  const L = trackLength(n);
  if (pos === HOME) return 0;
  if (pos >= L) return 105 + 4 * (pos - L);
  const start = startOf(seat, n);
  const base = 18 + 62 * (1 - toStart(pos, seat, n) / L);
  if (pos === start) return base + 4;
  // Gefahr: fremde Figuren, die mit einer Karte hierher kommen.
  let danger = 0;
  pawns.forEach((ps, s) => {
    if (s === seat) return;
    for (const p of ps) {
      if (p === HOME || p >= L) continue;
      const gap = (pos - p + L) % L;
      if (gap >= 1 && gap <= 13) danger++;
    }
  });
  // Auf einem fremden Start steht man jedem im Weg, der herauskommt.
  if (pawns.some((ps, s) => s !== seat && startOf(s, n) === pos && ps.includes(HOME))) danger += 2;
  return base * (1 - Math.min(0.5, 0.07 * danger));
}

/** Wie gut das Brett für die Seite von `seat` ist, verglichen mit den anderen. */
function boardValue(s: Pick<DogState, 'players' | 'teams' | 'rules'>, pawns: readonly number[][], seat: number): number {
  const L = trackLength(pawns.length);
  const goals = goalsOf(s);
  // Ohne Partner hat man eine Figur mehr: Es zählen die besten.
  const own = pawns.map((ps, i) => {
    const best = ps.map((p) => pawnValue(pawns, i, p)).sort((a, b) => b - a).slice(0, goals);
    // Ohne Figur auf der Bahn geht ohne Startkarte nichts mehr.
    const stuck = !isDone(pawns, i, goals) && !ps.some((p) => p >= 0 && p < L) ? 12 : 0;
    return best.reduce((x, y) => x + y, 0) - stuck;
  });
  const partner = partnerOf(s, seat);
  const side = (i: number) => {
    const p = partnerOf(s, i);
    return p === null ? own[i]! : (own[i]! + own[p]!) / 2;
  };
  const foes = own.flatMap((_, i) => (i === seat || i === partner ? [] : [side(i)]));
  const mean = foes.reduce((x, y) => x + y, 0) / foes.length;
  const won = isDone(pawns, seat, goals) && (partner === null || isDone(pawns, partner, goals)) ? 1000 : 0;
  return side(seat) + won - 0.5 * mean - 0.3 * Math.max(...foes);
}

/** Wie gern man eine Karte behält. */
function cardValue(s: DogState, seat: number, card: string): number {
  const rank = rankOf(card);
  const waiting = s.pawns[seat]!.includes(HOME) && !isDone(s.pawns, seat, goalsOf(s));
  if (rank === null) return 16;
  if (isStarter(rank)) return waiting ? 11 : 4;
  return rank === '7' ? 5 : rank === '4' ? 4 : rank === 'B' ? 3 : 1;
}

/** Beste Karte zum Weitergeben: Der Partner bekommt etwas Brauchbares, ein Gegner die schwächste. */
function giveChoice(s: DogState, seat: number, actions: Action[]): Action {
  const partner = partnerOf(s, seat);
  const starters = s.hands[seat]!.filter((c) => rankOf(c) === null || isStarter(rankOf(c)!));
  const L = trackLength(s.players.length);
  const stuck = partner !== null && !s.pawns[partner]!.some((p) => p >= 0 && p < L) && !isDone(s.pawns, partner, goalsOf(s));
  const need = stuck && (starters.length > 1 || s.pawns[seat]!.some((p) => p >= 0 && p < L));
  const score = (a: Action) => {
    const card = (a as { card: string }).card;
    const own = cardValue(s, seat, card);
    return need && starters.includes(card) ? 100 - own : -own;
  };
  return best(actions, score);
}

function best<T extends object>(list: readonly T[], score: (x: T) => number): T {
  let top = list[0]!;
  let value = -Infinity;
  for (const x of list) {
    const v = score(x);
    if (v > value) {
      value = v;
      top = x;
    }
  }
  return top;
}

const playScore = (s: DogState, seat: number, a: Action): number =>
  a.type === 'play' ? boardValue(s, boardAfter(s.pawns, a.rank, a.move).pawns, seat) - cardValue(s, seat, a.card) : a.type === 'discard' ? -cardValue(s, seat, a.card) : 0;

/** Karten, die weder auf der eigenen Hand noch in der Ablage liegen. Online stehen für sie nur Platzhalter im Tisch. */
function unseen(s: DogState, seat: number): string[] {
  const seen = new Set([...s.hands[seat]!, ...s.discard]);
  return fullDeck(JOKERS).map(cardId).filter((c) => !seen.has(c));
}

/** Fremde Karten neu verteilen: So weiß ein Probespiel nichts, was nicht offen liegt. */
export function mixUnknown(s: DogState, seat: number, rng: () => number): DogState {
  const pool = shuffle(unseen(s, seat), rng);
  return { ...s, hands: s.hands.map((h, i) => (i === seat ? h : pool.splice(0, h.length))), stock: pool };
}

const greedy = (s: DogState, seat: number, actions = legalActions(s, seat)): Action => (s.phase === 'give' ? giveChoice(s, seat, actions) : best(actions, (a) => playScore(s, seat, a)));

export function botAction(s: DogState, seat: number, level: Level, rng: () => number): Action | null {
  const actions = legalActions(s, seat);
  if (actions.length < 2) return actions[0] ?? null;
  if (level === 'leicht') return actions[Math.floor(rng() * actions.length)]!;
  if (level === 'mittel' || s.phase === 'give' || actions[0]!.type !== 'play') return greedy(s, seat, actions);
  const ranked = actions
    .map((a) => ({ a, v: playScore(s, seat, a) }))
    .sort((x, y) => y.v - x.v)
    .slice(0, DOG_TUNING.candidates);
  if (ranked.length === 1) return ranked[0]!.a;
  const worlds = Array.from({ length: DOG_TUNING.samples }, () => mixUnknown(s, seat, rng));
  return best(ranked, ({ a }) => worlds.reduce((sum, w) => sum + playOut(w, seat, a), 0)).a;
}

/** Einen Zug ausprobieren: Alle ziehen reihum wie „mittel“, bis man selbst noch einmal gezogen hat oder neu gegeben wird. */
function playOut(world: DogState, seat: number, first: Action): number {
  let s = applyAction(world, first, true);
  let own = false;
  while (s.phase === 'play' && s.round === world.round && !own) {
    own = s.turn === seat;
    s = applyAction(s, greedy(s, s.turn), true);
  }
  const keep = s.round === world.round ? s.hands[seat]!.reduce((x, c) => x + cardValue(s, seat, c), 0) : 0;
  return boardValue(s, s.pawns, seat) + keep;
}
