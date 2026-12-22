/**
 * Gewinnchance eines Skatspiels, bevor die erste Karte fällt: kleine gelernte Netze (Gewichte in
 * `skat-net.ts`) schätzen aus den zehn eigenen Karten, dem Gedrückten und dem Platz, wie viele Augen der
 * Alleinspieler macht. Gelernt aus Computerspielen (`bench/eval-data.ts`, `bench/eval-train.py`).
 * Daraus folgen Drücken, Ansage und Reizen; dieselbe Rechnung kann auch Menschen beim Reizen helfen.
 */
import { type Card, type Suit, SUITS, createDeck, sameCard } from './cards.js';
import { BASE_VALUE, matadors, nullValue } from './rules.js';
import { SKAT_NET } from './skat-net.js';
import type { RuleSet } from './types.js';

export type SoloKind = Suit | 'grand' | 'null';
export const SOLO_KINDS: readonly SoloKind[] = ['kreuz', 'pik', 'herz', 'karo', 'grand', 'null'];

/** Wahrscheinlichkeiten für die Augen des Alleinspielers: bis 30, 31–60, 61–89, ab 90 (Null: verloren in [1], gewonnen in [2]). */
export type Outcome = [number, number, number, number];

export interface NetData {
  /** Eingaben je Farbe, Zahl der Farben, weitere Eingaben, verborgene Schichten, Ausgaben. */
  dims: [number, number, number, number, number, number];
  weights: Float32Array;
}

/** Bit einer Karte in der Maske ihrer Farbe: A 10 K D B 9 8 7. */
const BIT: Record<Card['rank'], number> = { A: 1, '10': 2, K: 4, D: 8, B: 16, '9': 32, '8': 64, '7': 128 };
const EYE_OF_BIT = [11, 10, 4, 3, 2, 0, 0, 0];

/** Karten als Masken je Farbe (in der Reihenfolge von `SUITS`). */
type Masks = [number, number, number, number];
function masksOf(cards: readonly Card[]): Masks {
  const m: Masks = [0, 0, 0, 0];
  for (const c of cards) m[SUITS.indexOf(c.suit)]! |= BIT[c.rank];
  return m;
}
const maskEyes = (m: number) => {
  let n = 0;
  for (let i = 0; i < 5; i++) if ((m >> i) & 1) n += EYE_OF_BIT[i]!;
  return n;
};

/**
 * Beitrag einer Farbe (Karten auf der Hand, Karten im Skat) zur zweiten Schicht. Die erste Schicht sieht jede
 * Farbe für sich, also gibt es nur wenige verschiedene Beiträge: einmal gerechnet, dann gemerkt.
 */
const contributions = new Map<NetData, (Float32Array | undefined)[]>();
function contribution(net: NetData, held: number, away: number): Float32Array {
  let table = contributions.get(net);
  if (!table) contributions.set(net, (table = new Array<Float32Array | undefined>(1 << 16)));
  const key = held | (away << 8);
  const known = table[key];
  if (known) return known;
  const [si, , , h1, h2] = net.dims;
  const w = net.weights;
  const half = si >> 1;
  const side = new Float32Array(h1);
  for (let j = 0; j < h1; j++) side[j] = w[si * h1 + j]!;
  for (let bit = 0; bit < 8; bit++) {
    if (half === 7 && bit === 4) continue; // Buben zählen dort als Trumpf
    const row = half === 7 && bit > 4 ? bit - 1 : bit;
    if ((held >> bit) & 1) for (let j = 0; j < h1; j++) side[j]! += w[row * h1 + j]!;
    if ((away >> bit) & 1) for (let j = 0; j < h1; j++) side[j]! += w[(half + row) * h1 + j]!;
  }
  const out = new Float32Array(h2);
  const W2 = si * h1 + h1;
  for (let i = 0; i < h1; i++) if (side[i]! > 0) for (let j = 0; j < h2; j++) out[j]! += side[i]! * w[W2 + i * h2 + j]!;
  return (table[key] = out);
}

const hid = new Float64Array(64);
const res = new Float64Array(4);

/** Beginnt eine Rechnung: Grundwert der zweiten Schicht plus die Beiträge der Farben außer `skip`. */
function begin(net: NetData, held: Masks, away: Masks, skip: number): void {
  const [si, , gi, h1, h2] = net.dims;
  const b2 = si * h1 + h1 + (h1 + gi) * h2;
  for (let j = 0; j < h2; j++) hid[j] = net.weights[b2 + j]!;
  for (let s = 0; s < 4; s++) {
    if (s === skip) continue;
    const c = contribution(net, held[s]!, away[s]!);
    for (let j = 0; j < h2; j++) hid[j]! += c[j]!;
  }
}
/** Eine der weiteren Eingaben (Trumpf, Platz, gedrückte Augen). */
function input(net: NetData, i: number, x: number): void {
  const [si, , , h1, h2] = net.dims;
  const row = si * h1 + h1 + (h1 + i) * h2;
  for (let j = 0; j < h2; j++) hid[j]! += x * net.weights[row + j]!;
}
/** Letzte Schicht, Ergebnis in `res`. */
function finish(net: NetData): void {
  const [si, , gi, h1, h2, out] = net.dims;
  const w = net.weights;
  const W3 = si * h1 + h1 + (h1 + gi) * h2 + h2;
  const b3 = W3 + h2 * out;
  for (let k = 0; k < out; k++) res[k] = w[b3 + k]!;
  for (let j = 0; j < h2; j++) if (hid[j]! > 0) for (let k = 0; k < out; k++) res[k]! += hid[j]! * w[W3 + j * out + k]!;
}

function outcomeOf(kind: SoloKind, held: Masks, away: Masks, pos: number): Outcome {
  if (kind === 'null') {
    begin(SKAT_NET.null, held, away, -1);
    input(SKAT_NET.null, pos, 1);
    finish(SKAT_NET.null);
    const won = 1 / (1 + Math.exp(res[0]! - res[1]!));
    return [0, 1 - won, won, 0];
  }
  const net = kind === 'grand' ? SKAT_NET.grand : SKAT_NET.suit;
  const gi = net.dims[2];
  const trump = kind === 'grand' ? -1 : SUITS.indexOf(kind);
  begin(net, held, away, trump);
  for (let s = 0; s < 4; s++) if (held[s]! & 16) input(net, s, 1);
  if (trump >= 0) for (let bit = 0; bit < 8; bit++) if (bit !== 4 && (held[trump]! >> bit) & 1) input(net, 4 + (bit > 4 ? bit - 1 : bit), 1);
  input(net, gi - 4 + pos, 1);
  input(net, gi - 1, (maskEyes(away[0]) + maskEyes(away[1]) + maskEyes(away[2]) + maskEyes(away[3])) / 20);
  finish(net);
  const m = Math.max(res[0]!, res[1]!, res[2]!, res[3]!);
  const e = [Math.exp(res[0]! - m), Math.exp(res[1]! - m), Math.exp(res[2]! - m), Math.exp(res[3]! - m)];
  const sum = e[0]! + e[1]! + e[2]! + e[3]!;
  return [e[0]! / sum, e[1]! / sum, e[2]! / sum, e[3]! / sum];
}

/**
 * Wie geht dieses Spiel wohl aus? `kept` sind die zehn Handkarten, `skat` die zwei gedrückten (bzw. beim
 * Handspiel die im Skat), `pos` der Platz: 0 Vorhand, 1 Mittelhand, 2 Hinterhand.
 */
export const outcome = (kind: SoloKind, kept: readonly Card[], skat: readonly Card[], pos: number): Outcome => outcomeOf(kind, masksOf(kept), masksOf(skat), pos);

export interface Stakes {
  bid: number;
  scoring: RuleSet['scoring'];
  bockFactor: number;
}

/**
 * Erwartete Punkte des Alleinspielers im Vergleich zum Schnitt der beiden anderen (Seeger-Fabian: gewonnen
 * +50, verloren −50 und je 40 für die Gegner). `spitzen` mit oder ohne, positiv.
 */
export function expectedPoints(kind: SoloKind, p: Outcome, spitzen: number, hand: boolean, s: Stakes): number {
  const plus = s.scoring === 'einfach' ? 0 : 50;
  const minus = s.scoring === 'einfach' ? 0 : 90;
  const pay = (won: boolean, value: number) => (won ? value * s.bockFactor + plus : -2 * value * s.bockFactor - minus);
  if (kind === 'null') {
    const v = nullValue({ hand, ouvert: false });
    return v < s.bid ? -999 : p[2] * pay(true, v) + p[1] * pay(false, v);
  }
  const b = BASE_VALUE[kind];
  let ev = 0;
  for (let i = 0; i < 4; i++) {
    let v = b * (spitzen + 1 + Number(hand) + Number(i === 0 || i === 3));
    let won = i >= 2;
    if (v < s.bid) {
      won = false;
      v = Math.ceil(s.bid / b) * b;
    }
    ev += p[i]! * pay(won, v);
  }
  return ev;
}

export interface Plan {
  kind: SoloKind;
  discard: Card[];
  p: Outcome;
  spitzen: number;
  ev: number;
}

export const winChance = (p: Outcome): number => p[2] + p[3];

/** Zahl der Spitzen, mit oder ohne (Null: 0). */
const spitzenOf = (cards: readonly Card[], kind: SoloKind) => (kind === 'null' ? 0 : Math.abs(matadors(cards, kind)));

/** Je Spielart das beste Drücken für zwölf Karten, die beste Spielart zuerst. */
export function plansFor(hand12: readonly Card[], pos: number, s: Stakes, kinds: readonly SoloKind[] = SOLO_KINDS): Plan[] {
  const out: Plan[] = [];
  const held = masksOf(hand12);
  const away: Masks = [0, 0, 0, 0];
  const suitOf = hand12.map((c) => SUITS.indexOf(c.suit));
  const bitOf = hand12.map((c) => BIT[c.rank]);
  const flip = (i: number) => {
    held[suitOf[i]!]! ^= bitOf[i]!;
    away[suitOf[i]!]! ^= bitOf[i]!;
  };
  for (const kind of kinds) {
    const spitzen = spitzenOf(hand12, kind);
    let best: Plan | null = null;
    // Trumpf wird praktisch nie gedrückt; ohne zwei andere Karten gibt es keine Wahl.
    let from = hand12.map((_, i) => i);
    if (kind !== 'null') {
      const plain = from.filter((i) => hand12[i]!.rank !== 'B' && hand12[i]!.suit !== kind);
      if (plain.length >= 2) from = plain;
    }
    for (let a = 0; a < from.length; a++) {
      const i = from[a]!;
      flip(i);
      for (let b = a + 1; b < from.length; b++) {
        const j = from[b]!;
        flip(j);
        const p = outcomeOf(kind, held, away, pos);
        flip(j);
        const ev = expectedPoints(kind, p, spitzen, false, s);
        if (!best || ev > best.ev) best = { kind, discard: [hand12[i]!, hand12[j]!], p, spitzen, ev };
      }
      flip(i);
    }
    out.push(best!);
  }
  return out.sort((x, y) => y.ev - x.ev);
}

/** Aussichten eines Blatts vor dem Reizen, über viele mögliche Skats. */
export interface Forecast {
  /** Erwartete Punkte, wenn man beim Reizwert `bid` das Spiel bekommt und den Skat aufnimmt. */
  withSkat(bid: number): { ev: number; win: number };
  /** Bestes Handspiel bei diesem Reizwert. */
  handGame(bid: number): { kind: SoloKind; ev: number; win: number };
}

/** Bewertet zehn Karten, ohne den Skat zu kennen: über `samples` zufällige Skats. */
export function forecast(hand10: readonly Card[], pos: number, s: Omit<Stakes, 'bid'>, rng: () => number, samples = 40): Forecast {
  const rest = createDeck().filter((c) => !hand10.some((h) => sameCard(h, c)));
  const skats: Card[][] = [];
  for (let i = 0; i < samples; i++) {
    const a = Math.floor(rng() * rest.length);
    const b = Math.floor(rng() * (rest.length - 1));
    skats.push([rest[a]!, rest[b < a ? b : b + 1]!]);
  }
  const low = { ...s, bid: 18 };
  // Aussichtslose Spielarten (nach dem ersten Eindruck) nicht für jeden Skat durchrechnen.
  const plans = skats.map((sk) => plansFor([...hand10, ...sk], pos, low));
  const hands = SOLO_KINDS.map((kind) => skats.map((sk) => ({ p: outcome(kind, hand10, sk, pos), spitzen: spitzenOf([...hand10, ...sk], kind) })));
  return {
    withSkat(bid) {
      let ev = 0;
      let win = 0;
      for (const ps of plans) {
        let best = -Infinity;
        let w = 0;
        for (const p of ps) {
          const e = expectedPoints(p.kind, p.p, p.spitzen, false, { ...s, bid });
          if (e > best) {
            best = e;
            w = winWithBid(p.kind, p.p, p.spitzen, false, bid);
          }
        }
        ev += best;
        win += w;
      }
      return { ev: ev / plans.length, win: win / plans.length };
    },
    handGame(bid) {
      let best = { kind: SOLO_KINDS[0]!, ev: -Infinity, win: 0 };
      SOLO_KINDS.forEach((kind, k) => {
        const ev = hands[k]!.reduce((n, x) => n + expectedPoints(kind, x.p, x.spitzen, true, { ...s, bid }), 0) / skats.length;
        const win = hands[k]!.reduce((n, x) => n + winWithBid(kind, x.p, x.spitzen, true, bid), 0) / skats.length;
        if (ev > best.ev) best = { kind, ev, win };
      });
      return best;
    },
  };
}

/** Gewinnchance einschließlich Überreizen. */
export function winWithBid(kind: SoloKind, p: Outcome, spitzen: number, hand: boolean, bid: number): number {
  if (kind === 'null') return nullValue({ hand, ouvert: false }) >= bid ? p[2] : 0;
  const v = BASE_VALUE[kind] * (spitzen + 1 + Number(hand));
  return (v >= bid ? p[2] : 0) + (v + BASE_VALUE[kind] >= bid ? p[3] : 0);
}

/** Reizwerte, für die das Reiznetz die Aussichten schätzt. */
export const BID_POINTS = [18, 24, 36, 55] as const;

/**
 * Schneller Ersatz für `forecast`: erwartete Punkte je Reizwert aus `BID_POINTS`, direkt aus den zehn Karten.
 * Für Rückschlüsse aus dem Reizen anderer, wo Hunderte Blätter zu bewerten sind.
 */
export function bidOutlook(hand10: readonly Card[], pos: number): [number, number, number, number] {
  const net = SKAT_NET.bid;
  const held = masksOf(hand10);
  begin(net, held, [0, 0, 0, 0], -1);
  for (let k = 0; k < 4; k++) if (held[k]! & 16) input(net, k, 1);
  input(net, 4 + pos, 1);
  finish(net);
  return [res[0]! * 50, res[1]! * 50, res[2]! * 50, res[3]! * 50];
}

/** Aussichten zwischen den Stützwerten. */
export function outlookAt(o: readonly number[], bid: number): number {
  let i = 0;
  while (i < 2 && bid > BID_POINTS[i + 1]!) i++;
  const a = BID_POINTS[i]!;
  const x = Math.min(1.5, Math.max(0, (bid - a) / (BID_POINTS[i + 1]! - a)));
  return o[i]! + (o[i + 1]! - o[i]!) * x;
}
