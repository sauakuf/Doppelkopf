/**
 * Schneller Löser für offene Karten: Wie viele Augen bekommt die Spielerpartei, wenn alle bestmöglich spielen? Schafft bei
 * Ja-Nein-Fragen („mindestens 61?“) auch lange Restspiele. Gleiches Ergebnis wie `solve` in `sim.ts` (geprüft in
 * `test/solver.test.ts`), nicht für Ramsch.
 */
import { type World, EYES, partyEyes, tableFor } from './sim.js';

const TRUMP = 4;
const SIZE = 1 << 17;
// Innerhalb einer Probewelt ist eine Stellung durch die restlichen Karten, den Ausspieler und „Ruffarbe gespielt“ bestimmt.
const keyCards = new Int32Array(SIZE);
const keyTag = new Int32Array(SIZE);
const low = new Uint8Array(SIZE);
const high = new Uint8Array(SIZE);
let stamp = 1;

const H = new Int32Array(4);
let suit: readonly number[];
let power: readonly number[];
let mask: readonly number[];
let party = 0;
let ace = -1;
let aceSuit = -1;
let called = false;
let nodes = 0;
let budget = 0;

const bitIndex = (m: number) => 31 - Math.clz32(m & -m);
const count = (m: number) => {
  let n = 0;
  for (; m; m &= m - 1) n++;
  return n;
};

/** Neue Probewelt: Ergebnisse aus anderen gelten nicht mehr. */
export function newSearch(): void {
  stamp = stamp >= 1e8 ? 1 : stamp + 1;
}
export const searchNodes = (): number => nodes;

/** Augen der Spielerpartei am Ende, oder −1, wenn mehr als `maxNodes` Stellungen zu prüfen wären. */
export function solveFast(w: World, maxNodes = 1e9, alpha = -1, beta = 121): number {
  const t = tableFor(w.mode);
  ({ suit, power, mask } = t);
  for (let s = 0; s < 4; s++) H[s] = w.hands[s]!;
  party = w.party;
  ace = w.ace;
  aceSuit = ace < 0 ? -1 : suit[ace]!;
  called = w.called;
  nodes = 0;
  budget = maxNodes;
  const had = partyEyes(w);
  const lost = w.eyes.reduce((a, b) => a + b, 0) - had;
  const rest = 120 - had - lost;
  if (!w.cards.length) {
    const v = trick(w.turn, rest, alpha - had, beta - had);
    return v < 0 ? -1 : v + had;
  }
  let best = 0;
  let pot = 0;
  w.cards.forEach((c, i) => {
    if (i && beats(c, w.cards[best]!)) best = i;
    pot += EYES[c]!;
  });
  const v = play(w.cards.length, w.turn, suit[w.cards[0]!]!, w.cards[best]!, w.seats[best]!, pot, rest, alpha - had, beta - had);
  return v < 0 ? -1 : v + had;
}

const beats = (a: number, b: number): boolean => (suit[a] === suit[b] ? power[a]! > power[b]! : suit[a] === TRUMP);

function trick(leader: number, rest: number, alpha: number, beta: number): number {
  if (rest === 0 || !H[leader]) return 0;
  if (++nodes > budget) return -1;
  const cards = H[0]! | H[1]! | H[2]! | H[3]!;
  const tag = stamp * 8 + leader * 2 + (called ? 1 : 0);
  let h = Math.imul(cards, 0x9e3779b1) ^ (leader * 2 + (called ? 1 : 0));
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  const slot = (h ^ (h >>> 13)) & (SIZE - 1);
  let lo = 0;
  let hi = rest;
  if (keyCards[slot] === cards && keyTag[slot] === tag) {
    lo = low[slot]!;
    hi = high[slot]!;
  }
  if (lo >= beta || lo === hi) return lo;
  if (hi <= alpha) return hi;
  if (lo > alpha) alpha = lo;
  if (hi < beta) beta = hi;
  const v = play(0, leader, -1, -1, leader, 0, rest, alpha, beta);
  if (v < 0) return -1;
  keyCards[slot] = cards;
  keyTag[slot] = tag;
  low[slot] = v > alpha ? v : lo;
  high[slot] = v < beta ? v : hi;
  return v;
}

function legal(seat: number, led: number): number {
  const hand = H[seat]!;
  const a = ace >= 0 && !called && (hand >>> ace) & 1 ? 1 << ace : 0;
  if (led < 0) {
    if (!a) return hand;
    const cs = mask[aceSuit]!;
    return count(hand & cs) >= 4 ? hand : (hand & ~cs) | a;
  }
  const same = hand & mask[led]!;
  if (same) return same & a || same;
  return hand & ~a || hand;
}

/** Karte Nummer `n` des Stichs; `best` und `bestSeat`: was bisher vorn liegt. */
function play(n: number, seat: number, led: number, best: number, bestSeat: number, pot: number, rest: number, alpha: number, beta: number): number {
  if (n === 4) {
    const was = called;
    if (led === aceSuit) called = true;
    const gain = (party >> bestSeat) & 1 ? pot : 0;
    const v = trick(bestSeat, rest - pot, alpha - gain, beta - gain);
    called = was;
    return v < 0 ? -1 : v + gain;
  }
  const max = (party >> seat) & 1;
  let todo = legal(seat, led);
  const hand = H[seat]!;
  const all = H[0]! | H[1]! | H[2]! | H[3]!;
  const friend = n > 0 && ((party >> bestSeat) & 1) === max;
  let value = max ? -1 : 121;
  while (todo) {
    // Aussichtsreichste Karte zuerst: stechen, beim Partner schmieren, sonst klein.
    let c = -1;
    let top = -1e9;
    for (let m = todo; m; m &= m - 1) {
      const x = bitIndex(m);
      const e = EYES[x]!;
      const p = power[x]!;
      let v: number;
      if (n === 0) v = suit[x] === TRUMP ? p / 10 : e === 11 ? 25 : 5 - e;
      else if (beats(x, best)) v = friend ? e - p / 50 : 30 - p / 20 + (n === 3 ? e * 2 : 0);
      else v = friend ? e - (suit[x] === TRUMP ? 5 : 0) : -e - (suit[x] === TRUMP ? 5 : 0);
      if (v > top) [c, top] = [x, v];
    }
    todo &= ~(1 << c);
    // Benachbarte Karten mit gleichen Augen sind gleich gut: nur eine davon probieren.
    for (let m = todo & mask[suit[c]!]!; m; m &= m - 1) {
      const x = bitIndex(m);
      if (EYES[x] === EYES[c] && x !== ace && c !== ace && !between(x, c, all & ~hand, best)) todo &= ~(1 << x);
    }
    const lead = n === 0 ? suit[c]! : led;
    const wins = n === 0 || beats(c, best);
    H[seat] = hand & ~(1 << c);
    const v = play(n + 1, (seat + 1) & 3, lead, wins ? c : best, wins ? seat : bestSeat, pot + EYES[c]!, rest, alpha, beta);
    H[seat] = hand;
    if (v < 0) return -1;
    if (max) {
      if (v > value) value = v;
      if (v > alpha) alpha = v;
    } else {
      if (v < value) value = v;
      if (v < beta) beta = v;
    }
    if (alpha >= beta) break;
  }
  return value;
}

/** Liegt zwischen `a` und `b` (gleiche Farbe) noch eine fremde Karte oder die Karte, die im Stich vorn liegt? */
function between(a: number, b: number, others: number, best: number): boolean {
  const lo = Math.min(power[a]!, power[b]!);
  const hi = Math.max(power[a]!, power[b]!);
  const s = suit[a]!;
  if (best >= 0 && suit[best] === s && power[best]! > lo && power[best]! < hi) return true;
  for (let m = others & mask[s]!; m; m &= m - 1) {
    const p = power[bitIndex(m)]!;
    if (p > lo && p < hi) return true;
  }
  return false;
}
