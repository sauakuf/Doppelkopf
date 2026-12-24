/** Computergegner für Mau-Mau. Alle sehen nur die eigene Hand, die Ablage, die Kartenzahl der anderen und die letzten Züge. */
import { createRng, shuffle } from '@doppelkopf/skat-engine';
import { type MauAction, type MauCard, type MauState, type MauSuit, MAU_SUITS, applyMau, canDraw, canPass, canSayMau, handPoints, legalMauPlays, mauId } from './engine';

export type MauLevel = 'leicht' | 'mittel' | 'schwer' | 'profi';
export const MAU_LEVELS: readonly MauLevel[] = ['leicht', 'mittel', 'schwer', 'profi'];

/** Leicht vergisst manchmal „Mau“. */
const FORGET = 0.25;
/** Schwer: so oft wird jede mögliche Karte mit zufällig verteilten fremden Karten zu Ende gespielt. */
const SAMPLES = 100;
/**
 * Profi: viel mehr Probespiele, und die fremden Karten passen zu dem, was man gesehen hat (`remember`).
 * Beim Buben jede Farbe zu prüfen statt nur die eigenen, brachte nichts.
 */
export const MAU_PROFI = { samples: 1000, remember: true };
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

/** Eine Karte auf einer fremden Hand: was sie nicht sein kann. */
type Slot = { suit: MauSuit; rank: MauCard['rank'] | null }[];

/**
 * Was die letzten Züge über die fremden Karten verraten: Wer zieht, konnte nicht bedienen. Alle Karten, die er da hatte,
 * haben also weder die Farbe noch den Wert von damals (ein Bube kann es sein, den hebt man auch mal auf).
 */
export function mauSlots(g: MauState): Slot[][] {
  const { log } = g;
  const slots = g.hands.map((h, s) => {
    let n = h.length;
    for (const e of log) if ('seat' in e && e.seat === s) n += e.type === 'play' ? 1 : e.type === 'draw' ? -e.n : e.type === 'forgot' ? -1 : 0;
    return Array.from({ length: Math.max(0, n) }, (): Slot => []);
  });
  const plays = log.filter((e) => e.type === 'play').length;
  // Was vor dem ersten bekannten Zug oben lag; bei einem Buben fehlt der Wunsch.
  const before = g.discard[g.discard.length - 1 - plays];
  let top: Slot[number] | null = before && before.rank !== 'B' ? { suit: before.suit as MauSuit, rank: before.rank } : null;
  log.forEach((e, i) => {
    const own = slots[e.seat]!;
    if (e.type === 'play') {
      const last = log[i - 1];
      const could = (x: Slot) => !x.some((b) => b.suit === e.card.suit || b.rank === e.card.rank) || e.card.rank === 'B';
      // Gleich nach dem Ziehen kommt meist die gezogene Karte, sonst die, über die man am wenigsten weiß.
      let at = last?.type === 'draw' && last.seat === e.seat ? own.length - 1 : -1;
      if (at < 0) own.forEach((x, k) => could(x) && (at < 0 || x.length < own[at]!.length) && (at = k));
      own.splice(at < 0 ? 0 : at, 1);
      top = e.card.rank === 'B' ? { suit: e.wish!, rank: null } : { suit: e.card.suit as MauSuit, rank: e.card.rank };
    } else if (e.type === 'draw') {
      if (!e.penalty && top) for (const x of own) x.push(top);
      for (let k = 0; k < e.n; k++) own.push([]);
      // Ging es gleich beim Nächsten weiter, passte auch die gezogene Karte nicht.
      const next = log[i + 1];
      const stays = next ? next.seat === e.seat && next.type !== 'forgot' : g.turn === e.seat;
      if (!e.penalty && top && !stays && g.rules.playDrawn) own[own.length - 1]?.push(top);
    } else if (e.type === 'forgot') own.push([]);
  });
  return slots;
}

/** Alles, was `seat` nicht sieht, in fester Reihenfolge (sie darf nichts verraten). */
const unseenCards = (g: MauState, seat: number): MauCard[] =>
  [...g.stock, ...g.hands.flatMap((h, i) => (i === seat ? [] : h))].sort((a, b) => (mauId(a) < mauId(b) ? -1 : 1));

/** Fremde Hände passend zu `slots` aus den ungesehenen Karten ziehen; der Rest ist der Stapel. */
function fill(g: MauState, seat: number, unseen: readonly MauCard[], slots: Slot[][], rng: Rng): { hands: MauCard[][]; stock: MauCard[] } {
  const pool = shuffle(unseen, rng);
  const hands: MauCard[][] = g.hands.map((h, i) => (i === seat ? h : []));
  const todo = slots.flatMap((list, p) => (p === seat ? [] : list.slice(0, g.hands[p]!.length).map((slot) => ({ p, slot }))));
  todo.sort((a, b) => b.slot.length - a.slot.length);
  for (const { p, slot } of todo) {
    let at = pool.findIndex((c) => c.rank === 'B' || !slot.some((b) => b.suit === c.suit || b.rank === c.rank));
    if (at < 0) at = 0;
    hands[p]!.push(...pool.splice(at, 1));
  }
  hands.forEach((h, p) => p !== seat && h.push(...pool.splice(0, g.hands[p]!.length - h.length)));
  return { hands, stock: pool };
}

/** Die fremden Hände und der Stapel zufällig neu verteilt; bekannt sind nur die eigenen Karten und die Ablage. */
function guess(g: MauState, seat: number, rng: Rng, seen?: { unseen: readonly MauCard[]; slots: Slot[][] }): MauState {
  const cards = seen ? fill(g, seat, seen.unseen, seen.slots, rng) : dealAnew(g, seat, rng);
  // In Probespielen denkt jeder an sein „Mau“.
  return { ...g, deal: undefined, actions: undefined, rules: { ...g.rules, sayMau: false }, mauOpen: null, ...cards, log: [], seed: Math.floor(rng() * 2 ** 31) };
}

function dealAnew(g: MauState, seat: number, rng: Rng): { hands: MauCard[][]; stock: MauCard[] } {
  const unseen = shuffle([...g.stock, ...g.hands.flatMap((h, i) => (i === seat ? [] : h))], rng);
  let at = 0;
  const hands = g.hands.map((h, i) => (i === seat ? h : unseen.slice(at, (at += h.length))));
  return { hands, stock: unseen.slice(at) };
}

/** Wie gut ist das Ende für `seat`: gewonnen zählt am meisten, sonst wenige Minuspunkte. */
function outcome(g: MauState, seat: number): number {
  if (g.winner === seat) return 60 + g.hands.reduce((x, h) => x + handPoints(h), 0) / Math.max(1, g.hands.length - 1);
  return -handPoints(g.hands[seat]!);
}

function sampleMove(g: MauState, seat: number, legal: readonly MauCard[], rng: Rng, profi = false): MauAction {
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
  const seen = profi ? { unseen: unseenCards(g, seat), slots: MAU_PROFI.remember ? mauSlots(g) : g.hands.map(() => []) } : undefined;
  for (let i = 0; i < (profi ? MAU_PROFI.samples : SAMPLES); i++) {
    const world = guess(g, seat, rng, seen);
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
    return level === 'schwer' || level === 'profi' ? sampleMove(g, seat, legal, rng, level === 'profi') : ruleMove(g, seat, legal, rng);
  }
  if (canDraw(g, seat)) return { type: 'draw', seat };
  return canPass(g, seat) ? { type: 'pass', seat } : null;
}

/** Zug mit festem Zufall je Stand, damit derselbe Tisch dieselben Züge ergibt. */
export const mauBotMove = (g: MauState, seat: number, level: MauLevel, seed: number): MauAction | null => mauBotAction(g, seat, level, createRng(seed + g.moves * 7919 + seat));
