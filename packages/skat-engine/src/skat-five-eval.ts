/**
 * Gewinnchance bei Skat zu fünft: wie `skat-eval.ts`, aber mit sechs Farben, vier oder fünf Spielern, gerufenem
 * Partner und einstellbarer Gewinngrenze. Kleine gelernte Netze (`skat-five-net.ts`, erzeugt von
 * `bench/five-train.py`) schätzen aus Hand, Gedrücktem, Platz und gerufener Farbe, wie viele Augen die Partei des
 * Alleinspielers macht. Daraus folgen Reizen, Drücken, Ruf und Ansage.
 */
import { type Card, type Suit, SUITS6, createDeck, eyes, sameCard } from './cards.js';
import type { SkatFormat } from './format.js';
import { callableSuits } from './partner.js';
import { BASE_VALUE, matadors, nullValue } from './rules.js';
import { defenderBonus } from './scoring.js';
import { FIVE_NET } from './skat-five-net.js';
import type { RuleSet } from './types.js';

export type FiveKind = Suit | 'grand' | 'null';
const KINDS: readonly FiveKind[] = [...SUITS6, 'grand', 'null'];

/** Grenzen der Augenklassen: Klasse i heißt „mindestens EDGES[i - 1], weniger als EDGES[i]“. */
export const EDGES = [46, 61, 76, 91, 106, 121, 135] as const;

export interface FiveNet {
  /** Eingaben je Farbe, weitere Eingaben, verborgene Schichten, Ausgaben. */
  dims: [number, number, number, number, number];
  weights: Float32Array;
}

/** Bit einer Karte in der Maske ihrer Farbe: A 10 K D B 9 8 7. */
const BIT: Record<Card['rank'], number> = { A: 1, '10': 2, K: 4, D: 8, B: 16, '9': 32, '8': 64, '7': 128 };
const JACK = 16;
/** Eingabe einer Karte ohne Buben. */
const PLAIN_ROW = [0, 1, 2, 3, -1, 4, 5, 6];

type Masks = number[];
const masksOf = (cards: readonly Card[]): Masks => {
  const m = [0, 0, 0, 0, 0, 0];
  for (const c of cards) m[SUITS6.indexOf(c.suit)]! |= BIT[c.rank];
  return m;
};

const memo = new Map<FiveNet, Map<number, Float32Array>>();
/** Beitrag einer Farbe zur zweiten Schicht, einmal gerechnet und gemerkt (`called`: ihr Ass ist gerufen). */
function contribution(net: FiveNet, held: number, away: number, called: number): Float32Array {
  let table = memo.get(net);
  if (!table) memo.set(net, (table = new Map()));
  const key = held | (away << 8) | (called << 16);
  const known = table.get(key);
  if (known) return known;
  const [si, , h1, h2] = net.dims;
  const w = net.weights;
  const side = new Float32Array(h1);
  const add = (row: number) => {
    for (let j = 0; j < h1; j++) side[j]! += w[row * h1 + j]!;
  };
  add(si);
  const full = si === 16; // Null: der Bube ist eine normale Karte
  const half = full ? 8 : 7;
  for (let bit = 0; bit < 8; bit++) {
    const row = full ? bit : PLAIN_ROW[bit]!;
    if (row < 0) continue;
    if ((held >> bit) & 1) add(row);
    if ((away >> bit) & 1) add(half + row);
  }
  if (called) add(14);
  const out = new Float32Array(h2);
  const W2 = si * h1 + h1;
  for (let i = 0; i < h1; i++) if (side[i]! > 0) for (let j = 0; j < h2; j++) out[j]! += side[i]! * w[W2 + i * h2 + j]!;
  table.set(key, out);
  return out;
}

const hid = new Float64Array(64);
const res = new Float64Array(8);

/** Wahrscheinlichkeiten je Augenklasse (Null: [verloren, gewonnen]). */
function outcomeOf(net: FiveNet, kind: FiveKind, held: Masks, away: Masks, pos: number, awayEyes: number, ruf: Suit | null): number[] {
  const [si, gi, h1, h2, out] = net.dims;
  const w = net.weights;
  const W2 = si * h1 + h1;
  const b2 = W2 + (h1 + gi) * h2;
  for (let j = 0; j < h2; j++) hid[j] = w[b2 + j]!;
  const input = (i: number, x: number) => {
    const row = W2 + (h1 + i) * h2;
    for (let j = 0; j < h2; j++) hid[j]! += x * w[row + j]!;
  };
  const trump = kind === 'grand' || kind === 'null' ? -1 : SUITS6.indexOf(kind);
  const called = ruf ? SUITS6.indexOf(ruf) : -1;
  for (let s = 0; s < 6; s++) {
    if (s === trump) continue;
    const c = contribution(net, held[s]!, away[s]!, Number(s === called));
    for (let j = 0; j < h2; j++) hid[j]! += c[j]!;
  }
  if (kind === 'null') input(pos, 1);
  else {
    for (let s = 0; s < 6; s++) if (held[s]! & JACK) input(s, 1);
    if (trump >= 0) for (let bit = 0; bit < 8; bit++) if (bit !== 4 && (held[trump]! >> bit) & 1) input(6 + PLAIN_ROW[bit]!, 1);
    input(13 + pos, 1);
    input(18, awayEyes / 20);
  }
  const W3 = b2 + h2;
  const b3 = W3 + h2 * out;
  for (let k = 0; k < out; k++) res[k] = w[b3 + k]!;
  for (let j = 0; j < h2; j++) if (hid[j]! > 0) for (let k = 0; k < out; k++) res[k]! += hid[j]! * w[W3 + j * out + k]!;
  let top = -Infinity;
  for (let k = 0; k < out; k++) top = Math.max(top, res[k]!);
  const p: number[] = [];
  let sum = 0;
  for (let k = 0; k < out; k++) sum += p[k] = Math.exp(res[k]! - top);
  for (let k = 0; k < out; k++) p[k]! /= sum;
  return p;
}

const netFor = (f: SkatFormat, kind: FiveKind, ruf: Suit | null): FiveNet => {
  const set = f.variant === 'fuenf-geber-setzt-aus' ? FIVE_NET.geber : ruf ? FIVE_NET.partner : FIVE_NET.alle;
  return kind === 'null' ? (f.variant === 'fuenf-geber-setzt-aus' ? FIVE_NET.geber : FIVE_NET.alle).null : kind === 'grand' ? set.grand : set.suit;
};

export const fiveOutcome = (f: SkatFormat, kind: FiveKind, kept: readonly Card[], away: readonly Card[], pos: number, ruf: Suit | null): number[] =>
  outcomeOf(netFor(f, kind, ruf), kind, masksOf(kept), masksOf(away), pos, away.reduce((n, c) => n + eyes(c), 0), ruf);

/** Chance auf mindestens `goal` Augen, zwischen den Klassengrenzen gleichmäßig aufgeteilt. */
export function atLeast(p: readonly number[], goal: number): number {
  let sum = 0;
  for (let i = 0; i < p.length; i++) {
    const low = i === 0 ? 0 : EDGES[i - 1]!;
    const high = i === EDGES.length ? 181 : EDGES[i]!;
    if (goal <= low) sum += p[i]!;
    else if (goal < high) sum += (p[i]! * (high - goal)) / (high - low);
  }
  return sum;
}

export interface FiveStakes {
  bid: number;
  rules: RuleSet;
  bockFactor: number;
  tableSize: number;
}

/** Punkte des Alleinspielers im Vergleich zum Schnitt der anderen am Tisch. */
function pay(f: SkatFormat, s: FiveStakes, won: boolean, value: number, ruf: boolean): number {
  const list = (won ? value : -2 * value) * s.bockFactor;
  const others = s.tableSize - 1;
  if (s.rules.scoring === 'einfach') return list - (ruf ? list / 2 / others : 0);
  const mate = ruf ? list / 2 + (won ? 25 : -25) : 0;
  const foes = won ? 0 : defenderBonus(s.tableSize, f.players, ruf) * (f.players - 1 - Number(ruf));
  return list + (won ? 50 : -50) - (mate + foes) / others;
}

const goalOf = (f: SkatFormat, rules: RuleSet, ruf: boolean) => (f.variant === 'fuenf-alle-spielen' ? ((ruf ? rules.partnerWinAt : rules.soloWinAt) ?? f.winAt) : f.winAt);

/** Erwartete Punkte und Gewinnchance eines Spiels, einschließlich Überreizen. */
export function fiveValue(f: SkatFormat, kind: FiveKind, p: readonly number[], spitzen: number, hand: boolean, ruf: boolean, s: FiveStakes): { ev: number; win: number } {
  if (kind === 'null') {
    const v = nullValue({ hand, ouvert: false });
    return v < s.bid ? { ev: -999, win: 0 } : { ev: p[1]! * pay(f, s, true, v, false) + p[0]! * pay(f, s, false, v, false), win: p[1]! };
  }
  const b = BASE_VALUE[kind];
  const simple = b * (spitzen + 1 + Number(hand));
  const over = Math.ceil(s.bid / b) * b;
  const win = atLeast(p, goalOf(f, s.rules, ruf));
  const schneider = Math.min(win, p[p.length - 1]!);
  const own = p[0]!;
  const lost = 1 - win;
  let ev = 0;
  let chance = 0;
  const add = (q: number, won: boolean, value: number) => {
    const ok = value >= s.bid;
    ev += q * pay(f, s, won && ok, ok ? value : over, ruf);
    if (won && ok) chance += q;
  };
  add(schneider, true, simple + b);
  add(win - schneider, true, simple);
  const loser = Math.min(lost, own);
  add(loser, false, simple + b);
  add(lost - loser, false, simple);
  return { ev, win: chance };
}

export interface FivePlan {
  kind: FiveKind;
  ruf: Suit | null;
  discard: Card[];
  p: number[];
  spitzen: number;
  ev: number;
}

/** Je Spielart (und gerufener Farbe) das beste Drücken, die besten Pläne zuerst. `all`: Hand und Skat. */
export function fivePlans(f: SkatFormat, all: readonly Card[], pos: number, s: FiveStakes, partner: boolean): FivePlan[] {
  const out: FivePlan[] = [];
  const held = masksOf(all);
  const away = [0, 0, 0, 0, 0, 0];
  const suitOf = all.map((c) => SUITS6.indexOf(c.suit));
  const bitOf = all.map((c) => BIT[c.rank]);
  const eyeOf = all.map(eyes);
  for (const kind of KINDS) {
    const spitzen = kind === 'null' ? 0 : Math.abs(matadors(all, kind, f.suits));
    let from = all.map((_, i) => i);
    if (kind !== 'null') {
      const plain = from.filter((i) => all[i]!.rank !== 'B' && all[i]!.suit !== kind);
      if (plain.length >= f.skatSize) from = plain;
    }
    const calls = partner ? callableSuits(all, { kind, hand: false }, f.suits) : [];
    for (const ruf of calls.length ? calls : [null]) {
      const net = netFor(f, kind, ruf);
      let best: FivePlan | null = null;
      const chosen: number[] = [];
      const go = (start: number, left: number, sum: number) => {
        if (left === 0) {
          const p = outcomeOf(net, kind, held, away, pos, sum, ruf);
          const { ev } = fiveValue(f, kind, p, spitzen, false, ruf !== null, s);
          if (!best || ev > best.ev) best = { kind, ruf, discard: chosen.map((i) => all[i]!), p, spitzen, ev };
          return;
        }
        for (let k = start; k <= from.length - left; k++) {
          const i = from[k]!;
          held[suitOf[i]!]! ^= bitOf[i]!;
          away[suitOf[i]!]! ^= bitOf[i]!;
          chosen.push(i);
          go(k + 1, left - 1, sum + eyeOf[i]!);
          chosen.pop();
          held[suitOf[i]!]! ^= bitOf[i]!;
          away[suitOf[i]!]! ^= bitOf[i]!;
        }
      };
      go(0, f.skatSize, 0);
      out.push(best!);
    }
  }
  return out.sort((a, b) => b.ev - a.ev);
}

/** Aussichten eines Blatts vor dem Reizen über viele mögliche Skats. */
export interface FiveForecast {
  withSkat(bid: number): { ev: number; win: number };
  handGame(bid: number): { kind: FiveKind; ev: number; win: number };
}

export function fiveForecast(f: SkatFormat, hand: readonly Card[], pos: number, s: Omit<FiveStakes, 'bid'>, partner: boolean, rng: () => number, samples: number): FiveForecast {
  const rest = createDeck(f.suits).filter((c) => !hand.some((h) => sameCard(h, c)));
  const skats = Array.from({ length: samples }, () => {
    const pool = rest.slice();
    return Array.from({ length: f.skatSize }, () => pool.splice(Math.floor(rng() * pool.length), 1)[0]!);
  });
  const low = { ...s, bid: 16 };
  const plans = skats.map((sk) => fivePlans(f, [...hand, ...sk], pos, low, partner));
  const own = KINDS.map((kind) =>
    skats.map((sk) => ({ p: fiveOutcome(f, kind, hand, sk, pos, null), spitzen: kind === 'null' ? 0 : Math.abs(matadors([...hand, ...sk], kind, f.suits)) })),
  );
  return {
    withSkat(bid) {
      let ev = 0;
      let win = 0;
      for (const ps of plans) {
        const best = ps.map((p) => fiveValue(f, p.kind, p.p, p.spitzen, false, p.ruf !== null, { ...s, bid })).reduce((a, b) => (b.ev > a.ev ? b : a));
        ev += best.ev;
        win += best.win;
      }
      return { ev: ev / samples, win: win / samples };
    },
    handGame(bid) {
      return KINDS.map((kind, k) => {
        const xs = own[k]!.map((x) => fiveValue(f, kind, x.p, x.spitzen, true, false, { ...s, bid }));
        return { kind, ev: xs.reduce((n, x) => n + x.ev, 0) / samples, win: xs.reduce((n, x) => n + x.win, 0) / samples };
      }).reduce((a, b) => (b.ev > a.ev ? b : a));
    },
  };
}
