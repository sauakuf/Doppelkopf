/**
 * Schneller Löser für offene Karten („double dummy“), mit Bitmasken statt Kartenobjekten. Er beantwortet
 * „Bekommt der Alleinspieler noch mindestens x Augen?“ (Farbspiel, Grand) bzw. „Bleibt er ohne Stich?“ (Null),
 * wenn alle Karten offen liegen und jeder bestmöglich spielt. Damit lassen sich ganze Spiele ab der ersten
 * Karte lösen, nicht nur das Ende. Geht mit vier und sechs Farben und mit drei bis fünf Spielern.
 *
 * Karten sind hier Zahlen `klasse * 16 + rang`: Klasse 0 ist Trumpf, danach die Farben; ein höherer Rang sticht.
 */
import { type Card, SUITS6, createDeck, eyes } from './cards.js';
import { NORMAL_FORMAT, type SkatFormat } from './format.js';
import { isTrump, strength } from './rules.js';
import type { GameKind } from './types.js';

export interface KindTables {
  kind: GameKind;
  classes: number;
  /** Eigene Zahl einer Karte nach `cardKey`. */
  codeOf: Int16Array;
  cardOf: (Card | undefined)[];
  eyeOf: Uint8Array;
  /** Position der Klasse im Schlüssel (0 oder 1: welches Wort, dazu die Verschiebung). */
  word: Uint8Array;
  shift: Uint8Array;
}

const RANK_POS: Record<Card['rank'], number> = { A: 0, '10': 1, K: 2, D: 3, B: 4, '9': 5, '8': 6, '7': 7 };
/** Laufende Nummer einer Karte (0–47), unabhängig vom Spiel. */
export const cardKey = (c: Card): number => SUITS6.indexOf(c.suit) * 8 + RANK_POS[c.rank];

const TABLES = new Map<string, KindTables>();

export function kindTables(kind: GameKind, f: SkatFormat = NORMAL_FORMAT): KindTables {
  const id = `${kind}/${f.suits.length}`;
  const known = TABLES.get(id);
  if (known) return known;
  const classes = f.suits.length + 1;
  const deck = createDeck(f.suits);
  const byClass: Card[][] = Array.from({ length: classes }, () => []);
  for (const c of deck) byClass[isTrump(c, kind) ? 0 : 1 + f.suits.indexOf(c.suit)]!.push(c);
  const t: KindTables = {
    kind,
    classes,
    codeOf: new Int16Array(48).fill(-1),
    cardOf: new Array<Card | undefined>(classes * 16).fill(undefined),
    eyeOf: new Uint8Array(classes * 16),
    word: new Uint8Array(classes),
    shift: new Uint8Array(classes),
  };
  const used = [0, 0];
  byClass.forEach((cs, k) => {
    cs.sort((a, b) => strength(a, kind) - strength(b, kind));
    cs.forEach((c, i) => {
      t.codeOf[cardKey(c)] = k * 16 + i;
      t.cardOf[k * 16 + i] = c;
      t.eyeOf[k * 16 + i] = eyes(c);
    });
    const w = used[0]! + cs.length <= 32 ? 0 : 1;
    t.word[k] = w;
    t.shift[k] = used[w]!;
    used[w]! += cs.length;
  });
  TABLES.set(id, t);
  return t;
}

const TT_BITS = 15;
const TT_SIZE = 1 << TT_BITS;
/** Je Eintrag vier Zahlen: Schlüssel (2), Generation, dann untere Grenze, obere Grenze und beste Karte. */
const tt = new Int32Array(TT_SIZE * 4);
let generation = 0;

const MAX_DEPTH = 56;
const moveBuf = new Uint8Array(MAX_DEPTH * 16);
const scoreBuf = new Int32Array(MAX_DEPTH * 16);
const valBuf = new Int16Array(MAX_DEPTH * 16);
/** Gruppe nebeneinanderliegender eigener Karten (keine fremde dazwischen). */
const groupBuf = new Uint8Array(MAX_DEPTH * 16);
/** Karten, die zuletzt oft zum Erfolg führten, kommen früher dran (je Spieler und Karte). */
const history = new Int32Array(5 * 128);

const highBit = (m: number) => 31 - Math.clz32(m);

/** Eine Stellung mit offenen Karten. Nach `load` lassen sich beliebig viele Fragen dazu stellen. */
export class Solver {
  private readonly t: KindTables;
  private readonly n: number;
  private readonly C: number;
  private readonly isNull: boolean;
  /** Trümpfe ohne die Buben. */
  private readonly plainTrump: number;
  /** Karten je Spieler und Klasse. */
  private readonly h: Int32Array;
  /** Alle noch nicht gespielten Karten je Klasse. */
  private readonly u: Int32Array;
  /** 1 = Partei des Alleinspielers. */
  private readonly team: Uint8Array;
  private readonly trick = new Int16Array(5);
  private trickLen = 0;
  private left = 0;
  private cardsLeft = 0;
  private gen = 0;
  /** Verbrauchte Suchknoten seit `load`. */
  nodes = 0;
  private limit = Infinity;

  constructor(kind: GameKind, players = 3, f: SkatFormat = NORMAL_FORMAT) {
    this.t = kindTables(kind, f);
    this.n = players;
    this.C = this.t.classes;
    this.isNull = kind === 'null';
    this.plainTrump = kind === 'null' || kind === 'grand' || kind === 'ramsch' ? 0 : 0x7f;
    this.h = new Int32Array(players * this.C);
    this.u = new Int32Array(this.C);
    this.team = new Uint8Array(players);
  }

  /** Neue Kartenverteilung: Karten je Spieler als Zahlen, dazu die Partei des Alleinspielers. */
  load(hands: readonly ArrayLike<number>[], solo: readonly number[]): void {
    this.h.fill(0);
    this.u.fill(0);
    this.team.fill(0);
    for (const s of solo) this.team[s] = 1;
    this.trickLen = 0;
    this.left = 0;
    this.cardsLeft = 0;
    for (let s = 0; s < this.n; s++) {
      const cs = hands[s]!;
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i]!;
        this.h[s * this.C + (c >> 4)]! |= 1 << (c & 15);
        this.u[c >> 4]! |= 1 << (c & 15);
        this.left += this.t.eyeOf[c]!;
        this.cardsLeft++;
      }
    }
    this.gen = ++generation;
    history.fill(0);
    this.nodes = 0;
  }

  /**
   * Schafft der Alleinspieler ab hier noch mindestens `target` Augen (im Null: keinen Stich mehr)? Der laufende
   * Stich `trick` (in Spielreihenfolge, Karten nicht mehr auf der Hand) zählt mit, `turn` ist am Zug.
   * Null, wenn mehr als `maxNodes` Suchknoten nötig wären.
   */
  atLeast(target: number, turn: number, trick: readonly number[] = [], maxNodes = Infinity): boolean | null {
    this.limit = this.nodes + maxNodes;
    this.trickLen = 0;
    let pts = 0;
    let bestCard = -1;
    let bestSeat = -1;
    const first = (turn - trick.length + this.n) % this.n;
    for (let i = 0; i < trick.length; i++) {
      const c = trick[i]!;
      this.trick[this.trickLen++] = c;
      pts += this.t.eyeOf[c]!;
      if (bestCard < 0 || this.beats(c, bestCard)) {
        bestCard = c;
        bestSeat = (first + i) % this.n;
      }
    }
    const r = this.isNull
      ? this.searchNull(turn, bestCard, bestSeat, 0)
      : this.search(turn, target, pts, bestCard, bestSeat, 0) >= target;
    return this.nodes > this.limit ? null : r;
  }

  /** Wie `atLeast`, nachdem `seat` die Karte `c` (noch auf der Hand) in den laufenden Stich gelegt hat. */
  after(c: number, seat: number, trick: readonly number[], target: number, maxNodes = Infinity): boolean | null {
    const k = c >> 4;
    const bit = 1 << (c & 15);
    const e = this.t.eyeOf[c]!;
    const o = seat * this.C + k;
    this.h[o]! ^= bit;
    this.u[k]! ^= bit;
    this.left -= e;
    this.cardsLeft--;
    const now = [...trick, c];
    let r: boolean | null;
    if (now.length < this.n) r = this.atLeast(target, seat + 1 === this.n ? 0 : seat + 1, now, maxNodes);
    else {
      let best = 0;
      let pts = 0;
      now.forEach((x, i) => {
        pts += this.t.eyeOf[x]!;
        if (i && this.beats(x, now[best]!)) best = i;
      });
      const winner = (seat + 1 + best) % this.n;
      if (this.isNull && this.team[winner]) r = false;
      else r = this.atLeast(this.team[winner] ? target - pts : target, winner, [], maxNodes);
    }
    this.h[o]! ^= bit;
    this.u[k]! ^= bit;
    this.left += e;
    this.cardsLeft++;
    return r;
  }

  private beats(c: number, best: number): boolean {
    return c >> 4 === best >> 4 ? c > best : c >> 4 === 0;
  }

  /** Kann `seat` die beste Karte `best` noch überstechen (Bedienpflicht beachtet)? */
  private canBeat(seat: number, lead: number, best: number): boolean {
    const o = seat * this.C;
    const inLead = this.h[o + lead]!;
    const bc = best >> 4;
    if (inLead) return bc === lead && inLead >> ((best & 15) + 1) !== 0;
    const tr = this.h[o]!;
    return tr !== 0 && (bc !== 0 || tr >> ((best & 15) + 1) !== 0);
  }

  /** Augen, die `seat` voraussichtlich in den Stich gibt: viele, wenn seine Partei ihn macht, sonst wenige. */
  private adds(seat: number, lead: number, own: boolean): number {
    const o = seat * this.C;
    const eyeOf = this.t.eyeOf;
    const m = this.h[o + lead]!;
    if (m) {
      if (lead === 0) return own ? (m & this.plainTrump ? eyeOf[highBit(m & this.plainTrump)]! : 2) : eyeOf[31 - Math.clz32(m & -m)]!;
      return eyeOf[lead * 16 + (own ? highBit(m) : highBit(m & -m))]!;
    }
    let best = own ? 0 : 99;
    for (let k = own ? 1 : 0; k < this.C; k++) {
      const x = this.h[o + k]!;
      if (!x) continue;
      const e = eyeOf[k * 16 + (own ? highBit(x) : highBit(x & -x))]!;
      if (own ? e > best : e < best) best = e;
    }
    return best === 99 ? 0 : best;
  }

  /** Sucht die erlaubten, nicht gleichwertigen Karten und sortiert die aussichtsreichen nach vorn. */
  private gen_(seat: number, pts: number, best: number, bestSeat: number, depth: number, hashMove: number): number {
    const { h, u, C, n, team, trick, trickLen } = this;
    const eyeOf = this.t.eyeOf;
    const o = seat * C;
    const lead = trickLen ? trick[0]! >> 4 : -1;
    const base = depth * 16;
    const mine = team[seat]!;
    let cnt = 0;
    let group = 0;
    let from = 0;
    let to = C;
    if (lead >= 0 && h[o + lead]!) {
      from = lead;
      to = lead + 1;
    }
    for (let k = from; k < to; k++) {
      let m = h[o + k]!;
      if (!m) continue;
      // Fremde Karten dieser Klasse, auch die schon im Stich liegenden, trennen gleichwertige Karten.
      let others = u[k]! & ~m;
      for (let i = 0; i < trickLen; i++) if (trick[i]! >> 4 === k) others |= 1 << (trick[i]! & 15);
      let prevEye = -1;
      let prevBit = -1;
      group++;
      while (m) {
        const bit = highBit(m);
        m &= ~(1 << bit);
        const c = k * 16 + bit;
        const e = eyeOf[c]!;
        if (prevBit >= 0) {
          if ((others & ((1 << prevBit) - (1 << (bit + 1)))) !== 0) group++;
          else if (prevEye === e) {
            prevBit = bit;
            continue;
          }
        }
        prevEye = e;
        prevBit = bit;
        let s: number;
        if (c === hashMove) s = 1 << 30;
        else {
          let bc = best;
          let bs = bestSeat;
          if (bc < 0 || this.beats(c, bc)) {
            bc = c;
            bs = seat;
          }
          // Wer macht den Stich voraussichtlich, wenn jeder sticht, der kann?
          let side = team[bs]!;
          const l = lead < 0 ? k : lead;
          let friend = false;
          for (let j = trickLen + 1, q = seat + 1; j < n; j++, q++) {
            const p = q >= n ? q - n : q;
            if (this.canBeat(p, l, bc)) {
              if (team[p] !== mine) {
                side = team[p]!;
                friend = false;
                break;
              }
              friend = true;
            }
          }
          if (friend) side = mine;
          let v = pts + e;
          for (let j = trickLen + 1, q = seat + 1; j < n; j++, q++) {
            const p = q >= n ? q - n : q;
            v += this.adds(p, l, team[p] === side);
          }
          if (side === mine) s = 200 + v * 4 - (k === 0 ? 10 + (bit >> 1) : 0) + (lead < 0 && k === 0 && mine ? 20 : 0);
          else s = 100 - v * 4 - (k === 0 ? 10 + bit : 0) - (bit >> 1);
          s = s * 20000 + history[seat * 128 + c]!;
        }
        let i = cnt++;
        while (i > 0 && scoreBuf[base + i - 1]! < s) {
          scoreBuf[base + i] = scoreBuf[base + i - 1]!;
          moveBuf[base + i] = moveBuf[base + i - 1]!;
          groupBuf[base + i] = groupBuf[base + i - 1]!;
          i--;
        }
        scoreBuf[base + i] = s;
        moveBuf[base + i] = c;
        groupBuf[base + i] = group;
      }
    }
    return cnt;
  }

  private slot(turn: number): number {
    const { u, t, C } = this;
    let a = 0;
    let b = turn;
    for (let k = 0; k < C; k++) {
      if (t.word[k]) b |= u[k]! << (t.shift[k]! + 3);
      else a |= u[k]! << t.shift[k]!;
    }
    this.keyA = a;
    this.keyB = b;
    let x = Math.imul(a ^ (a >>> 15), 0x9e3779b1) ^ Math.imul(b + 0x7f4a7c15, 0x85ebca6b);
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
    return ((x ^ (x >>> 16)) & (TT_SIZE - 1)) << 2;
  }
  private keyA = 0;
  private keyB = 0;

  /**
   * Grenzwert der Augen, die der Alleinspieler noch bekommt: ein Ergebnis ab `target` heißt „mindestens so viele“,
   * eines darunter „höchstens so viele“.
   */
  private search(seat: number, target: number, pts: number, best: number, bestSeat: number, depth: number): number {
    const start = this.trickLen === 0;
    if (target <= 0) return 0;
    if (target > this.left + pts) return this.left + pts;
    if (++this.nodes > this.limit) return 0;
    let idx = -1;
    let a = 0;
    let b = 0;
    let hm = -1;
    if (start && this.cardsLeft > this.n) {
      idx = this.slot(seat);
      a = this.keyA;
      b = this.keyB;
      if (tt[idx] === a && tt[idx + 1] === b && tt[idx + 2] === this.gen) {
        const e = tt[idx + 3]!;
        if ((e & 255) >= target) return e & 255;
        if (((e >> 8) & 255) < target) return (e >> 8) & 255;
        hm = e >> 16;
      }
    }
    const { h, u, n, team, trick, t, C } = this;
    const cnt = this.gen_(seat, pts, best, bestSeat, depth, hm);
    const max = team[seat] === 1;
    const base = depth * 16;
    const last = this.trickLen === n - 1;
    let res = max ? -1 : 999;
    let cut = moveBuf[base]!;
    if (last && cnt > 1 && this.cardsLeft > n) {
      // Steht für eine der Karten schon im Speicher, dass sie reicht?
      for (let i = 0; i < cnt; i++) {
        const c = moveBuf[base + i]!;
        const k = c >> 4;
        const e = t.eyeOf[c]!;
        const ns = best < 0 || (k === best >> 4 ? c > best : k === 0) ? seat : bestSeat;
        const g = team[ns] ? pts + e : 0;
        u[k]! ^= 1 << (c & 15);
        const x = this.slot(ns);
        u[k]! ^= 1 << (c & 15);
        if (tt[x] === this.keyA && tt[x + 1] === this.keyB && tt[x + 2] === this.gen) {
          const v = g + (max ? tt[x + 3]! & 255 : (tt[x + 3]! >> 8) & 255);
          if (max ? v >= target : v < target) return v;
        }
      }
    }
    for (let i = 0; i < cnt; i++) {
      const c = moveBuf[base + i]!;
      const k = c >> 4;
      const bit = 1 << (c & 15);
      const e = t.eyeOf[c]!;
      // Fast gleichwertig zu einer schon probierten Karte (nur andere Augen): Das Ergebnis weicht höchstens um
      // den Unterschied der Augen ab, weil sonst alles gleich bleibt.
      let skip = false;
      for (let j = 0; j < i; j++) {
        const x = moveBuf[base + j]!;
        if (x >> 4 !== k || groupBuf[base + j] !== groupBuf[base + i]) continue;
        const dx = Math.abs(t.eyeOf[x]! - e);
        const v = valBuf[base + j]!;
        if (max ? v + dx < target : v - dx >= target) {
          skip = true;
          const g = max ? v + dx : v - dx;
          if (max ? g > res : g < res) res = g;
          break;
        }
      }
      if (skip) {
        valBuf[base + i] = max ? -99 : 299;
        continue;
      }
      h[seat * C + k]! ^= bit;
      u[k]! ^= bit;
      this.left -= e;
      this.cardsLeft--;
      const wins = best < 0 || (k === best >> 4 ? c > best : k === 0);
      const nb = wins ? c : best;
      const ns = wins ? seat : bestSeat;
      let r: number;
      if (last) {
        const saved0 = trick[0]!;
        const saved1 = trick[1]!;
        const saved2 = trick[2]!;
        const saved3 = trick[3]!;
        this.trickLen = 0;
        const g = team[ns] ? pts + e : 0;
        r = g + this.search(ns, target - g, 0, -1, -1, depth + 1);
        this.trickLen = n - 1;
        trick[0] = saved0;
        trick[1] = saved1;
        trick[2] = saved2;
        trick[3] = saved3;
      } else {
        trick[this.trickLen++] = c;
        r = this.search(seat + 1 === n ? 0 : seat + 1, target, pts + e, nb, ns, depth + 1);
        this.trickLen--;
      }
      h[seat * C + k]! ^= bit;
      u[k]! ^= bit;
      this.left += e;
      this.cardsLeft++;
      if (this.nodes > this.limit) return 0;
      valBuf[base + i] = r;
      if (max ? r > res : r < res) res = r;
      if (r >= target === max) {
        cut = c;
        const hi = seat * 128 + c;
        history[hi]! += this.cardsLeft;
        if (history[hi]! > 1 << 14) for (let q = 0; q < history.length; q++) history[q]! >>= 1;
        break;
      }
    }
    if (idx >= 0) this.store(idx, a, b, target, res, cut);
    return res;
  }

  private store(idx: number, a: number, b: number, target: number, res: number, cut: number): void {
    let lo = 0;
    let hi = 255;
    if (tt[idx] === a && tt[idx + 1] === b && tt[idx + 2] === this.gen) {
      lo = tt[idx + 3]! & 255;
      hi = (tt[idx + 3]! >> 8) & 255;
    } else {
      tt[idx] = a;
      tt[idx + 1] = b;
      tt[idx + 2] = this.gen;
    }
    if (res >= target) lo = Math.max(lo, res);
    else hi = Math.min(hi, res);
    tt[idx + 3] = lo | (hi << 8) | (cut << 16);
  }

  /** Null: Bleibt die Partei des Alleinspielers ohne (weiteren) Stich? */
  private searchNull(seat: number, best: number, bestSeat: number, depth: number): boolean {
    if (this.cardsLeft === 0 && this.trickLen === 0) return true;
    if (++this.nodes > this.limit) return false;
    let idx = -1;
    let a = 0;
    let b = 0;
    if (this.trickLen === 0) {
      idx = this.slot(seat);
      a = this.keyA;
      b = this.keyB;
      if (tt[idx] === a && tt[idx + 1] === b && tt[idx + 2] === this.gen) return tt[idx + 3] === 1;
    }
    const { h, u, n, team, trick, C } = this;
    const lead = this.trickLen ? trick[0]! >> 4 : -1;
    const max = team[seat] === 1;
    const base = depth * 16;
    const o = seat * C;
    let cnt = 0;
    // Alleinspieler: höchste Karte, die drunter bleibt, sonst Gefährliches abwerfen. Gegner: tief bleiben bzw. ausspielen.
    let from = 0;
    let to = C;
    if (lead >= 0 && h[o + lead]!) {
      from = lead;
      to = lead + 1;
    }
    for (let k = from; k < to; k++) {
      let m = h[o + k]!;
      if (!m) continue;
      let others = u[k]! & ~m;
      if (best >> 4 === k && best >= 0) others |= 1 << (best & 15);
      let prevBit = -1;
      while (m) {
        const bit = highBit(m);
        m &= ~(1 << bit);
        if (prevBit >= 0 && (others & ((1 << prevBit) - (1 << (bit + 1)))) === 0) {
          prevBit = bit;
          continue;
        }
        prevBit = bit;
        const c = k * 16 + bit;
        let s: number;
        if (lead < 0) s = max ? 20 - bit : (this.soloHas(k) ? 40 : 0) - bit;
        else if (k !== lead) s = max ? bit * 2 - pop(h[o + k]!) : 10 - pop(h[o + k]!) + bit;
        else if (max) s = c < best ? 40 + bit : 20 - bit;
        else s = 20 - bit;
        let i = cnt++;
        while (i > 0 && scoreBuf[base + i - 1]! < s) {
          scoreBuf[base + i] = scoreBuf[base + i - 1]!;
          moveBuf[base + i] = moveBuf[base + i - 1]!;
          i--;
        }
        scoreBuf[base + i] = s;
        moveBuf[base + i] = c;
      }
    }
    let res = !max;
    for (let i = 0; i < cnt; i++) {
      const c = moveBuf[base + i]!;
      const k = c >> 4;
      const bit = 1 << (c & 15);
      const wins = best < 0 || (k === best >> 4 && c > best);
      const nb = wins ? c : best;
      const ns = wins ? seat : bestSeat;
      let r: boolean;
      const lastOne = this.trickLen === n - 1;
      if (lastOne && team[ns]) r = false;
      else {
        h[o + k]! ^= bit;
        u[k]! ^= bit;
        this.cardsLeft--;
        if (lastOne) {
          const l = this.trickLen;
          const s0 = trick[0]!;
          this.trickLen = 0;
          r = this.searchNull(ns, -1, -1, depth + 1);
          this.trickLen = l;
          trick[0] = s0;
        } else {
          trick[this.trickLen++] = c;
          r = this.searchNull(seat + 1 === n ? 0 : seat + 1, nb, ns, depth + 1);
          this.trickLen--;
        }
        h[o + k]! ^= bit;
        u[k]! ^= bit;
        this.cardsLeft++;
        if (this.nodes > this.limit) return false;
      }
      if (r === max) {
        res = max;
        break;
      }
    }
    if (idx >= 0) {
      tt[idx] = a;
      tt[idx + 1] = b;
      tt[idx + 2] = this.gen;
      tt[idx + 3] = res ? 1 : 0;
    }
    return res;
  }

  private soloHas(k: number): boolean {
    for (let s = 0; s < this.n; s++) if (this.team[s] && this.h[s * this.C + k]) return true;
    return false;
  }
}

function pop(m: number): number {
  let n = 0;
  while (m) {
    m &= m - 1;
    n++;
  }
  return n;
}
