/**
 * Schnelle Probespiele für Bauernskat: Karten als Zahlen 0–31, offene Karten als Bitmasken. Eine Probewelt kennt auch die
 * verdeckten Karten. Dieselben Regeln wie `bauernskat.ts` (geprüft in `test/bauern-sim.test.ts`).
 *
 * Die Nummern sind je Spielart so vergeben, dass die Karten einer Farbe (und die Trümpfe) nebeneinander stehen, die stärkere
 * mit der höheren Nummer.
 */
import { type Card, cardId, createDeck, eyes } from './cards.js';
import type { BauernState } from './bauernskat.js';
import { playSuit, strength, trumpOrder } from './rules.js';

export type BauernSimKind = NonNullable<BauernState['kind']>;

export interface BauernTable {
  kind: BauernSimKind;
  cards: Card[];
  index: Map<string, number>;
  /** Alle Karten derselben Farbe bzw. alle Trümpfe. */
  group: Int32Array;
  trump: number;
  eyes: Uint8Array;
}

const tables = new Map<BauernSimKind, BauernTable>();
export function bauernTable(kind: BauernSimKind): BauernTable {
  let t = tables.get(kind);
  if (!t) {
    const suits = ['trumpf', 'kreuz', 'pik', 'herz', 'karo'];
    const cards = createDeck().sort((a, b) => suits.indexOf(playSuit(a, kind)) - suits.indexOf(playSuit(b, kind)) || strength(a, kind) - strength(b, kind));
    const group = new Int32Array(32);
    cards.forEach((c, i) => cards.forEach((d, j) => playSuit(c, kind) === playSuit(d, kind) && (group[i]! |= 1 << j)));
    const trumps = trumpOrder(kind).length;
    t = { kind, cards, index: new Map(cards.map((c, i) => [cardId(c), i])), group, trump: trumps ? (1 << trumps) - 1 : 0, eyes: Uint8Array.from(cards, eyes) };
    tables.set(kind, t);
  }
  return t;
}

export const bitOf = (m: number): number => 31 - Math.clz32(m & -m);
const highOf = (m: number): number => 31 - Math.clz32(m);
export function bitCount(m: number): number {
  let n = 0;
  for (; m; m &= m - 1) n++;
  return n;
}

export interface BauernWorld {
  t: BauernTable;
  /** Offene Karten je Sitz. */
  open: [number, number];
  /** Karte, die unter einer Karte liegt (−1: keine). */
  under: Int8Array;
  turn: 0 | 1;
  /** Karte des Ausspielers im laufenden Stich, −1 vor dem Ausspielen. */
  led: number;
  eyes: [number, number];
  tricks: [number, number];
  /** Im Null endet das Spiel mit dem ersten Stich dieses Sitzes. */
  nullSeat: 0 | 1 | null;
  /** In diesem Stich freigespielte Karte des Ausspielers. */
  freed: number;
}

export const cloneBauernWorld = (w: BauernWorld): BauernWorld => ({ ...w, open: [...w.open], eyes: [...w.eyes], tricks: [...w.tricks] });

export function bauernMoves(w: BauernWorld): number {
  const hand = w.open[w.turn];
  return w.led < 0 ? hand : hand & w.t.group[w.led]! || hand;
}

const beats = (t: BauernTable, a: number, b: number): boolean => ((t.group[b]! >>> a) & 1 ? a > b : ((t.trump >>> a) & 1) === 1);

export function playBauern(w: BauernWorld, c: number): void {
  const me = w.turn;
  w.open[me] &= ~(1 << c);
  if (w.led < 0) {
    w.led = c;
    w.freed = w.under[c]!;
    w.turn = me ? 0 : 1;
    return;
  }
  const win = beats(w.t, c, w.led) ? me : me ? 0 : 1;
  if (w.freed >= 0) w.open[me ? 0 : 1] |= 1 << w.freed;
  if (w.under[c]! >= 0) w.open[me] |= 1 << w.under[c]!;
  w.eyes[win] += w.t.eyes[c]! + w.t.eyes[w.led]!;
  w.tricks[win]++;
  w.led = -1;
  w.freed = -1;
  w.turn = win;
  if (w.nullSeat === win) w.open = [0, 0];
}

const pickBy = (m: number, f: (c: number) => number): number => {
  let best = -1;
  let top = -Infinity;
  for (; m; m &= m - 1) {
    const c = bitOf(m);
    const v = f(c);
    if (v > top) [best, top] = [c, v];
  }
  return best;
};

/** Eine Karte nach Faustregeln. Sieht nur, was offen liegt. */
export function bauernPolicy(w: BauernWorld): number {
  const { t, led } = w;
  const legal = bauernMoves(w);
  if ((legal & (legal - 1)) === 0) return bitOf(legal);
  const me = w.turn;
  const isTrump = (c: number) => (t.trump >>> c) & 1;
  const theirs = w.open[me ? 0 : 1];
  const avoid = t.kind === 'ramsch' || w.nullSeat === me;
  if (led < 0) {
    if (avoid || t.kind === 'null') return pickBy(legal, (c) => -(c % 8) - t.eyes[c]!);
    // Sichere Stiche mit Augen zuerst, Trumpf ziehen, sonst klein ausspielen.
    return pickBy(legal, (c) => {
      const same = theirs & t.group[c]!;
      const safe = same ? !(same >>> c) : isTrump(c) || !(theirs & t.trump);
      if (safe) return 20 + t.eyes[c]! + (same ? 0 : 2) - (isTrump(c) && !same ? 25 : 0);
      return -t.eyes[c]! * 2 - (isTrump(c) ? 4 : 0) - (c % 8) / 10;
    });
  }
  let win = 0;
  for (let m = legal; m; m &= m - 1) if (beats(t, bitOf(m), led)) win |= m & -m;
  const lose = legal & ~win;
  if (avoid) return lose ? pickBy(lose, (c) => t.eyes[c]! * 2 + (c % 8)) : pickBy(win, (c) => -t.eyes[c]!);
  if (t.kind === 'null') return win ? pickBy(win, (c) => -c) : pickBy(lose, (c) => c % 8);
  const pot = t.eyes[led]!;
  if (win) {
    const c = pickBy(win, (x) => t.eyes[x]! - (isTrump(x) ? 3 + (x & 15) / 2 : 0));
    if (!lose || pot + t.eyes[c]! >= (isTrump(c) ? 4 : 1)) return c;
  }
  return pickBy(lose || legal, (c) => -t.eyes[c]! - (isTrump(c) ? 2 : 0) - (c % 8) / 10);
}

/** Spielt die Welt nach Faustregeln zu Ende. */
export function playOutBauern(w: BauernWorld): BauernWorld {
  while (w.open[w.turn]) playBauern(w, bauernPolicy(w));
  return w;
}

/** Zugtausch-Tabelle: Schlüssel sind die offenen Karten beider und der Ausspieler. */
const TT_SIZE = 1 << 17;
const ttA = new Int32Array(TT_SIZE);
const ttB = new Int32Array(TT_SIZE);
/** Welt und Ausspieler, damit alte Einträge nicht gelten. */
const ttTag = new Int32Array(TT_SIZE);
const ttLow = new Uint8Array(TT_SIZE);
const ttHigh = new Uint8Array(TT_SIZE);
let stamp = 1;

let T: BauernTable;
let U: Int8Array;
let N: 0 | 1 | null;
/** Im Ramsch will jeder wenig Augen. */
let flip = false;
let nodes = 0;
let budget = 0;

/**
 * Augen, die Sitz 0 ab jetzt noch bekommt, wenn beide mit offenen Karten bestmöglich spielen (Alpha-Beta).
 * Vor dem Ausspielen aufgerufen; `rest` sind die Augen, die noch im Spiel sind.
 */
function search(a: number, b: number, leader: 0 | 1, rest: number, alpha: number, beta: number): number {
  if (!(a | b)) return N === 0 ? 1 : 0;
  if (rest === 0) return 0;
  if (++nodes > budget) return -1;
  let h = Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b) ^ leader;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  const slot = (h ^ (h >>> 13)) & (TT_SIZE - 1);
  const tag = stamp * 2 + leader;
  let low = 0;
  let high = rest;
  if (ttTag[slot] === tag && ttA[slot] === a && ttB[slot] === b) {
    low = ttLow[slot]!;
    high = ttHigh[slot]!;
    if (low >= beta || low === high) return low;
    if (high <= alpha) return high;
    if (low > alpha) alpha = low;
    if (high < beta) beta = high;
  }
  const a0 = alpha;
  const b0 = beta;
  const max = (leader === 0) !== flip;
  const mine = leader ? b : a;
  const theirs = leader ? a : b;
  let best = max ? -1 : 121;
  // Hohe Karten zuerst, Trümpfe vorweg.
  for (let round = 0; round < 2; round++) {
    let m = round === 0 ? mine & T.trump : mine & ~T.trump;
    while (m) {
      const c = highOf(m);
      m &= ~(1 << c);
      const v = answer(c, mine, theirs, leader, rest, alpha, beta);
      if (v < 0) return -1;
      if (max) {
        if (v > best) best = v;
        if (v > alpha) alpha = v;
      } else {
        if (v < best) best = v;
        if (v < beta) beta = v;
      }
      if (alpha >= beta) break;
    }
    if (alpha >= beta) break;
  }
  ttTag[slot] = tag;
  ttA[slot] = a;
  ttB[slot] = b;
  ttLow[slot] = best > a0 ? best : low;
  ttHigh[slot] = best < b0 ? best : high;
  return best;
}

/** Der andere legt zu `c` zu; Karten beider noch vor dem Stich. */
function answer(c: number, mine: number, theirs: number, leader: 0 | 1, rest: number, alpha: number, beta: number): number {
  const max = (leader === 1) !== flip;
  const other: 0 | 1 = leader ? 0 : 1;
  let lead = mine & ~(1 << c);
  if (U[c]! >= 0) lead |= 1 << U[c]!;
  const same = theirs & T.group[c]!;
  const legal = same || theirs;
  // Zuerst knapp stechen, dann die Karten, die verlieren.
  const over = same ? (c === 31 ? 0 : same & (-1 << (c + 1))) : legal & T.trump;
  let best = max ? -1 : 121;
  for (let round = 0; round < 2; round++) {
    for (let m = round === 0 ? over : legal & ~over; m; m &= m - 1) {
      const d = bitOf(m);
      let hand = theirs & ~(1 << d);
      if (U[d]! >= 0) hand |= 1 << U[d]!;
      const win: 0 | 1 = round === 0 ? other : leader;
      const pot = T.eyes[c]! + T.eyes[d]!;
      let v: number;
      if (N !== null) v = win === N ? (N === 0 ? 0 : 1) : search(leader ? hand : lead, leader ? lead : hand, win, rest, alpha, beta);
      else {
        const gain = win === 0 ? pot : 0;
        v = search(leader ? hand : lead, leader ? lead : hand, win, rest - pot, alpha - gain, beta - gain);
        if (v >= 0) v += gain;
      }
      if (v < 0) return -1;
      if (max) {
        if (v > best) best = v;
        if (v > alpha) alpha = v;
      } else {
        if (v < best) best = v;
        if (v < beta) beta = v;
      }
      if (alpha >= beta) return best;
    }
  }
  return best;
}

/**
 * Endstand der Augen von Sitz 0 bei bestem Spiel mit offenen Karten (im Null 1, wenn Sitz 0 gewinnt, sonst 0).
 * −1, wenn mehr als `maxNodes` Stellungen zu prüfen wären.
 */
export function solveBauern(w: BauernWorld, maxNodes = 1e9, alpha = -1, beta = 121): number {
  T = w.t;
  U = w.under;
  N = w.nullSeat;
  flip = w.t.kind === 'ramsch';
  nodes = 0;
  budget = maxNodes;
  const had = N === null ? w.eyes[0] : 0;
  const rest = N === null ? 120 - w.eyes[0] - w.eyes[1] : 1;
  if (N !== null && w.tricks[N] > 0) return N === 0 ? 0 : 1;
  const v = w.led < 0
    ? search(w.open[0], w.open[1], w.turn, rest, alpha - had, beta - had)
    : answerRoot(w, rest, alpha - had, beta - had);
  return v < 0 ? -1 : v + had;
}

function answerRoot(w: BauernWorld, rest: number, alpha: number, beta: number): number {
  const leader = w.turn ? 0 : 1;
  // Steht die Welt mitten im Stich, liegt die Karte darunter nur in `freed`.
  U = w.under.slice();
  U[w.led] = w.freed;
  return answer(w.led, w.open[leader] | (1 << w.led), w.open[w.turn], leader, rest, alpha, beta);
}

/** Neue Welt: Ergebnisse aus anderen Welten gelten nicht mehr. */
export function newBauernSearch(): void {
  stamp = stamp >= 1e9 ? 1 : stamp + 1;
}
export const bauernNodes = (): number => nodes;
