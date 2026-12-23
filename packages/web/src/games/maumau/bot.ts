/** Computergegner für Mau-Mau. Alle sehen nur die eigene Hand, die Ablage und die Kartenzahl der anderen. */
import { createRng, shuffle } from '@doppelkopf/skat-engine';
import { type MauAction, type MauCard, type MauState, type MauSuit, MAU_SUITS, applyMau, canDraw, canPass, canSayMau, handPoints, legalMauPlays, mauId } from './engine';

export type MauLevel = 'leicht' | 'mittel' | 'schwer';
export const MAU_LEVELS: readonly MauLevel[] = ['leicht', 'mittel', 'schwer'];

/** Leicht vergisst manchmal „Mau“. */
const FORGET = 0.25;
/** Schwer: so oft wird jede mögliche Karte mit zufällig verteilten fremden Karten zu Ende gespielt. */
const SAMPLES = 100;
/** Probespiele, die sich hinziehen, werden abgebrochen und nach Karten bewertet. */
const MAX_MOVES = 120;

type Rng = () => number;

/** Wunschfarbe: die, von der man selbst am meisten hat (Buben zählen nicht, sie passen immer). */
function bestSuit(hand: readonly MauCard[], rng: Rng): MauSuit {
  const count = (s: MauSuit) => hand.filter((c) => c.suit === s && c.rank !== 'B').length;
  return shuffle(MAU_SUITS, rng).reduce((a, b) => (count(b) > count(a) ? b : a));
}

const playOf = (seat: number, card: MauCard, hand: readonly MauCard[], rng: Rng): MauAction => ({
  type: 'play',
  seat,
  card: mauId(card),
  ...(card.rank === 'B' ? { wish: bestSuit(hand.filter((c) => c !== card), rng) } : {}),
});

/** Faustregeln: Buben aufheben, Siebenen und Achten gegen einen Nachbarn mit wenig Karten, sonst die lange Farbe. */
function ruleMove(g: MauState, seat: number, legal: readonly MauCard[], rng: Rng): MauAction {
  const hand = g.hands[seat]!;
  const n = g.hands.length;
  const next = g.hands[(seat + g.dir + n) % n]!.length;
  const value = (c: MauCard) => {
    if (c.rank === 'B') return hand.length <= 2 ? 6 : next <= 2 ? 3 : -4;
    const follow = hand.filter((x) => x !== c && x.rank !== 'B' && x.suit === c.suit).length;
    const attack = c.rank === '7' || c.rank === '8' ? (next <= 2 ? 6 : 0.5) : 0;
    return follow + attack + handPoints([c]) * 0.05 + rng() * 0.2;
  };
  const best = legal.map((c) => [value(c), c] as const).reduce((a, b) => (b[0] > a[0] ? b : a))[1];
  return playOf(seat, best, hand, rng);
}

/** Ein Zug nach Faustregeln, ohne „Mau“ (für Probespiele). */
function quickMove(g: MauState, rng: Rng): MauAction {
  const seat = g.turn!;
  const legal = legalMauPlays(g, seat);
  if (legal.length) return ruleMove(g, seat, legal, rng);
  return { type: g.drawn ? 'pass' : 'draw', seat };
}

/** Die fremden Hände und der Stapel zufällig neu verteilt; bekannt sind nur die eigenen Karten und die Ablage. */
function guess(g: MauState, seat: number, rng: Rng): MauState {
  const unseen = shuffle([...g.stock, ...g.hands.flatMap((h, i) => (i === seat ? [] : h))], rng);
  let at = 0;
  const hands = g.hands.map((h, i) => (i === seat ? h : unseen.slice(at, (at += h.length))));
  // In Probespielen denkt jeder an sein „Mau“.
  return { ...g, deal: undefined, actions: undefined, rules: { ...g.rules, sayMau: false }, mauOpen: null, hands, stock: unseen.slice(at), log: [], seed: Math.floor(rng() * 2 ** 31) };
}

/** Wie gut ist das Ende für `seat`: gewonnen zählt am meisten, sonst wenige Minuspunkte. */
function outcome(g: MauState, seat: number): number {
  if (g.winner === seat) return 60 + g.hands.reduce((x, h) => x + handPoints(h), 0) / Math.max(1, g.hands.length - 1);
  return -handPoints(g.hands[seat]!);
}

function sampleMove(g: MauState, seat: number, legal: readonly MauCard[], rng: Rng): MauAction {
  const hand = g.hands[seat]!;
  const options: MauAction[] = legal.flatMap((c): MauAction[] => {
    if (c.rank !== 'B') return [{ type: 'play', seat, card: mauId(c) }];
    // Wünschen lohnt nur, was man selbst hat; sonst irgendeine Farbe.
    const own = MAU_SUITS.filter((s) => hand.some((x) => x !== c && x.rank !== 'B' && x.suit === s));
    return (own.length ? own : [bestSuit([], rng)]).map((wish) => ({ type: 'play', seat, card: mauId(c), wish }));
  });
  // Nichts legen kann besser sein, wenn sonst nur ein Bube passt.
  if (legal.every((c) => c.rank === 'B')) options.push({ type: g.drawn ? 'pass' : 'draw', seat });
  if (options.length === 1) return options[0]!;
  const score = options.map(() => 0);
  for (let i = 0; i < SAMPLES; i++) {
    const world = guess(g, seat, rng);
    options.forEach((o, k) => {
      let s = applyMau(world, o);
      for (let m = 0; m < MAX_MOVES && s.winner === null; m++) s = applyMau(s, quickMove(s, rng));
      score[k]! += outcome(s, seat);
    });
  }
  return options[score.indexOf(Math.max(...score))]!;
}

/** Zug des Computers auf Platz `seat`, oder null, wenn er gerade nichts zu tun hat. */
export function mauBotAction(g: MauState, seat: number, level: MauLevel, rng: Rng = Math.random): MauAction | null {
  if (g.winner !== null || g.turn !== seat) return null;
  const legal = legalMauPlays(g, seat);
  if (legal.length) {
    if (canSayMau(g, seat) && (level !== 'leicht' || rng() >= FORGET)) return { type: 'mau', seat };
    if (level === 'leicht') return playOf(seat, legal[Math.floor(rng() * legal.length)]!, g.hands[seat]!, rng);
    return level === 'schwer' ? sampleMove(g, seat, legal, rng) : ruleMove(g, seat, legal, rng);
  }
  if (canDraw(g, seat)) return { type: 'draw', seat };
  return canPass(g, seat) ? { type: 'pass', seat } : null;
}

/** Zug mit festem Zufall je Stand, damit derselbe Tisch dieselben Züge ergibt. */
export const mauBotMove = (g: MauState, seat: number, level: MauLevel, seed: number): MauAction | null => mauBotAction(g, seat, level, createRng(seed + g.moves * 7919 + seat));
