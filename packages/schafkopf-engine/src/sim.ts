/**
 * Schnelle Probespiele für die Computergegner: Karten als Zahlen 0–31, Hände als Bitmasken, alle Hände offen.
 * Dieselben Regeln wie `rules.ts` (geprüft in `test/sim.test.ts`).
 */
import { type Card, RANKS, eyes } from '@doppelkopf/skat-engine';
import { type TrumpMode, followSuit, power } from './rules.js';
import { type SkSuit, SK_SUITS } from './types.js';

export const cardIndex = (c: Card): number => SK_SUITS.indexOf(c.suit as SkSuit) * 8 + RANKS.indexOf(c.rank);
export const cardAt = (i: number): Card => ({ suit: SK_SUITS[i >> 3]!, rank: RANKS[i & 7]! });
const ALL = Array.from({ length: 32 }, (_, i) => cardAt(i));
export const EYES: readonly number[] = ALL.map(eyes);

/** Farbe 4 ist Trumpf. */
const TRUMP = 4;

interface ModeTable {
  suit: number[];
  power: number[];
  /** Karten je Farbe als Bitmaske. */
  mask: number[];
  /** Wie ungern man die Karte hergibt (hohe Trümpfe), in Augen. */
  cost: number[];
}

const tables = new Map<TrumpMode, ModeTable>();
export function tableFor(mode: TrumpMode): ModeTable {
  let t = tables.get(mode);
  if (!t) {
    const suit = ALL.map((c) => {
      const f = followSuit(c, mode);
      return f === 'trumpf' ? TRUMP : SK_SUITS.indexOf(f);
    });
    const pw = ALL.map((c) => power(c, mode));
    const mask = [0, 0, 0, 0, 0];
    suit.forEach((s, i) => (mask[s]! |= 1 << i));
    const cost = suit.map((s, i) => (s !== TRUMP ? 0 : pw[i]! >= 200 ? 9 : pw[i]! >= 100 ? 6 : 2));
    tables.set(mode, (t = { suit, power: pw, mask, cost }));
  }
  return t;
}

const bitIndex = (m: number) => 31 - Math.clz32(m & -m);
export function bits(m: number): number[] {
  const out: number[] = [];
  for (; m; m &= m - 1) out.push(bitIndex(m));
  return out;
}
const count = (m: number) => {
  let n = 0;
  for (; m; m &= m - 1) n++;
  return n;
};

export interface World {
  mode: TrumpMode;
  hands: number[];
  /** Sitz am Zug. */
  turn: number;
  /** Karten im laufenden Stich und wer sie gelegt hat. */
  cards: number[];
  seats: number[];
  /** Sitze der Spielerpartei als Bitmaske; im Ramsch 0. */
  party: number;
  declarer: number;
  ramsch: boolean;
  /** Gerufenes Ass (−1: keines) und ob die Ruffarbe schon gespielt wurde. */
  ace: number;
  called: boolean;
  eyes: number[];
  tricks: number[];
}

export const cloneWorld = (w: World): World => ({ ...w, hands: w.hands.slice(), cards: w.cards.slice(), seats: w.seats.slice(), eyes: w.eyes.slice(), tricks: w.tricks.slice() });

export function legalMask(w: World, seat: number): number {
  const t = tableFor(w.mode);
  const hand = w.hands[seat]!;
  const ace = w.ace >= 0 && !w.called && hand & (1 << w.ace) ? 1 << w.ace : 0;
  const callSuit = ace ? t.mask[t.suit[w.ace]!]! : 0;
  if (w.cards.length === 0) return !ace || count(hand & callSuit) >= 4 ? hand : (hand & ~callSuit) | ace;
  const same = hand & t.mask[t.suit[w.cards[0]!]!]!;
  if (same) return same & ace || same;
  return hand & ~ace || hand;
}

const beats = (t: ModeTable, a: number, b: number) => (t.suit[a] === t.suit[b] ? t.power[a]! > t.power[b]! : t.suit[a] === TRUMP);
const bestIn = (t: ModeTable, cards: readonly number[]) => {
  let b = 0;
  for (let i = 1; i < cards.length; i++) if (beats(t, cards[i]!, cards[b]!)) b = i;
  return b;
};

export function playIn(w: World, card: number): void {
  const t = tableFor(w.mode);
  w.hands[w.turn]! &= ~(1 << card);
  w.cards.push(card);
  w.seats.push(w.turn);
  if (w.cards.length < 4) {
    w.turn = (w.turn + 1) & 3;
    return;
  }
  const win = w.seats[bestIn(t, w.cards)]!;
  w.eyes[win]! += EYES[w.cards[0]!]! + EYES[w.cards[1]!]! + EYES[w.cards[2]!]! + EYES[w.cards[3]!]!;
  w.tricks[win]!++;
  if (w.ace >= 0 && t.suit[w.cards[0]!] === t.suit[w.ace]) w.called = true;
  w.cards = [];
  w.seats = [];
  w.turn = win;
}

/** Kann Sitz `s` im laufenden Stich `card` (Farbe `led` angespielt) noch überstechen? */
function canBeat(w: World, t: ModeTable, s: number, card: number, led: number): boolean {
  const same = w.hands[s]! & t.mask[led]!;
  for (let m = same || w.hands[s]! & t.mask[TRUMP]!; m; m &= m - 1) if (beats(t, bitIndex(m), card)) return true;
  return false;
}

const argmax = (m: number, f: (c: number) => number): number => {
  let best = -1;
  let top = -Infinity;
  for (; m; m &= m - 1) {
    const c = bitIndex(m);
    const v = f(c);
    if (v > top) [best, top] = [c, v];
  }
  return best;
};

/** Eine vernünftige Karte nach Faustregeln (kennt in der Probewelt alle Hände). */
export function policy(w: World): number {
  const t = tableFor(w.mode);
  const me = w.turn;
  const legal = legalMask(w, me);
  if ((legal & (legal - 1)) === 0) return bitIndex(legal);
  if (w.ramsch) return ramschPolicy(w, t, legal);
  const mine = (w.party >> me) & 1;
  const foe = (s: number) => ((w.party >> s) & 1) !== mine;
  const low = (c: number) => -EYES[c]! - t.cost[c]! - t.power[c]! / 1000;

  if (w.cards.length === 0) {
    const foes = [1, 2, 3].map((i) => (me + i) & 3).filter(foe);
    const foeTrumps = foes.some((s) => w.hands[s]! & t.mask[TRUMP]!);
    return argmax(legal, (c) => {
      const s = t.suit[c]!;
      const safe = !foes.some((f) => canBeat(w, t, f, c, s));
      if (s === TRUMP) {
        if (!mine) return safe ? -8 - t.cost[c]! / 2 : -14 - EYES[c]! - t.cost[c]!;
        // Die Spielerpartei zieht Trumpf, solange die Gegner welchen haben.
        if (!foeTrumps) return -5 - t.cost[c]!;
        return safe ? 9 + t.power[c]! / 1000 : 1 - EYES[c]! - t.cost[c]! / 3;
      }
      if (safe) return 8 + EYES[c]! / 2;
      // Die Gegner suchen das gerufene Ass.
      const search = !mine && w.ace >= 0 && !w.called && s === t.suit[w.ace] ? 8 : 0;
      return search - 2 - EYES[c]!;
    });
  }

  const led = t.suit[w.cards[0]!]!;
  const b = bestIn(t, w.cards);
  const best = w.cards[b]!;
  let pot = 0;
  for (const c of w.cards) pot += EYES[c]!;
  /** Gegner, die nach mir noch legen. */
  const rest: number[] = [];
  for (let k = 1; k < 4 - w.cards.length; k++) if (foe((me + k) & 3)) rest.push((me + k) & 3);
  const secure = (c: number) => !rest.some((s) => canBeat(w, t, s, c, led));
  const smear = (c: number) => EYES[c]! - t.cost[c]! * 1.2 - t.power[c]! / 1000;
  if (!foe(w.seats[b]!) && secure(best)) return argmax(legal, smear);
  // Selbst sicher stechen, wenn es sich lohnt.
  let take = 0;
  for (let m = legal; m; m &= m - 1) {
    const c = bitIndex(m);
    if (beats(t, c, best) && secure(c)) take |= 1 << c;
  }
  if (take) {
    const c = argmax(take, smear);
    if (pot + EYES[c]! + (4 - w.cards.length) * 2 >= t.cost[c]!) return c;
  }
  // Ein Partner nach mir kann den Stich sicher holen: schmieren.
  for (let k = 1; k < 4 - w.cards.length; k++) {
    const s = (me + k) & 3;
    if (foe(s)) continue;
    for (let m = legalMask(w, s); m; m &= m - 1) if (beats(t, bitIndex(m), best) && secure(bitIndex(m))) return argmax(legal, smear);
  }
  return argmax(legal, low);
}

/** Ramsch: möglichst keine Augen bekommen. */
function ramschPolicy(w: World, t: ModeTable, legal: number): number {
  if (w.cards.length === 0) return argmax(legal, (c) => -t.power[c]! - EYES[c]! * 2 - (t.suit[c] === TRUMP ? 5 : 0));
  const best = w.cards[bestIn(t, w.cards)]!;
  let under = 0;
  for (let m = legal; m; m &= m - 1) if (!beats(t, bitIndex(m), best)) under |= 1 << bitIndex(m);
  if (under) return argmax(under, (c) => EYES[c]! + t.cost[c]! + t.power[c]! / 1000);
  // Muss übernehmen: als Letzter mit der höchsten Karte, sonst mit der kleinsten.
  return w.cards.length === 3 ? argmax(legal, (c) => t.power[c]! - EYES[c]! * 3) : argmax(legal, (c) => -t.power[c]! - EYES[c]!);
}

/** Augen der Spielerpartei bei bestem Spiel aller mit offenen Karten (Alpha-Beta). Nur für wenige Restkarten. */
export function solve(w: World, alpha = -1, beta = 121): number {
  if (!w.hands[w.turn]) return partyEyes(w);
  const max = (w.party >> w.turn) & 1;
  const t = tableFor(w.mode);
  const moves = bits(legalMask(w, w.turn));
  if (moves.length > 1) moves.sort((a, b) => t.power[b]! - t.power[a]! + (EYES[b]! - EYES[a]!) / 20);
  let best = max ? -1 : 121;
  for (const c of moves) {
    const n = cloneWorld(w);
    playIn(n, c);
    const v = solve(n, alpha, beta);
    if (max) {
      if (v > best) best = v;
      if (v > alpha) alpha = v;
    } else {
      if (v < best) best = v;
      if (v < beta) beta = v;
    }
    if (alpha >= beta) break;
  }
  return best;
}

export const partyEyes = (w: World): number => w.eyes.reduce((n, e, s) => n + ((w.party >> s) & 1 ? e : 0), 0);
export const partyTricks = (w: World): number => w.tricks.reduce((n, e, s) => n + ((w.party >> s) & 1 ? e : 0), 0);

/** Spielt die Welt nach Faustregeln zu Ende. */
export function playOut(w: World): World {
  while (w.hands[w.turn]) playIn(w, policy(w));
  return w;
}
