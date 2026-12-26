import { type Card, eyes, sameFace } from './cards.js';
import { type TrumpScheme, cardPower, isKaroAss, isKreuzBube, isTrump, playSuit, trumpIndex } from './rules.js';
import { type Play, type Schwein, type Seat, nextSeat } from './types.js';

/**
 * Genaues Endspiel mit offenen Karten (Minimax mit Alpha-Beta-Schnitt) für zwei feste Parteien. Karten sind hier
 * Nummern und Hände Bitmasken, damit auch fünf Stiche in den Probespielen schnell genug sind.
 */
export interface Endgame {
  scheme: TrumpScheme;
  promoted: readonly Schwein[];
  hands: readonly (readonly Card[])[];
  /** Gehört der Sitz zur eigenen Partei? */
  mine: readonly boolean[];
  /**
   * Diese Sitze spielen nicht das Beste, sondern jede erlaubte Karte gleich oft (gezählt wird der Durchschnitt). Nur
   * einen Stich, den die eigene Partei schon hat, übernehmen sie nicht, wenn es anders geht.
   */
  random?: readonly boolean[];
  /** Bisherige Karten des laufenden Stichs. */
  plays: readonly Play[];
  turn: Seat;
  trickNo: number;
  totalTricks: number;
  secondDulle: boolean;
  dulleExceptLast: boolean;
  sp: { doppelkopf: boolean; fuchs: boolean; karlchen: boolean; karlchenGefangen: boolean; fuchsAmSchwanz: boolean };
  /** Eigene Augen aus fertigen Stichen. */
  base: number;
  /** Diese Karte legt `turn` zuerst. */
  first: Card | null;
  /** Wert am Ende: eigene Augen und Saldo der Sonderpunkte. */
  value: (eyes: number, specials: number) => number;
  /**
   * Ist `value` linear in Augen und Sonderpunkten, bis auf Zuschläge, die unter `below` und ab `from` eigenen Augen
   * gleich bleiben, gelten gemerkte Stellungen dort für jeden Augenstand. Sonst null.
   */
  linear: { below: number; from: number } | null;
  /** Statt `linear`: `value` springt nur beim Erreichen dieser eigenen Augen und ist dazwischen linear (Spielpunkte). */
  jumps?: readonly number[];
}

/** Gemerkte Stellungen am Stichanfang mit Schranken für den Wert. Gilt nur für dieselben Hände und Parteien. */
export type Memo = Map<number, { lo: number; hi: number }>;

/** Stärke von Karten, die weder Trumpf noch die ausgespielte Farbe sind. */
const OFF_SUIT = -1;
const SIDE = ['9', 'B', 'D', 'K', '10', 'A'];

export function solveEndgame(g: Endgame, memo: Memo = new Map()): number {
  // Nummern: erst die Handkarten (höchstens 24), dann die Karten auf dem Tisch.
  const cards = [...g.hands.flat(), ...g.plays.map((p) => p.card)];
  const n = cards.length;
  const suits = ['trumpf', 'kreuz', 'pik', 'herz', 'karo'];
  const suit = cards.map((c) => suits.indexOf(playSuit(c, g.scheme)));
  // Trümpfe ab 900 aufwärts, Fehlkarten nach Rang.
  const power = cards.map((c) => (isTrump(c, g.scheme) || g.promoted.some((p) => sameFace(p, c)) ? cardPower(c, g.scheme, g.promoted) : SIDE.indexOf(c.rank)));
  const points = cards.map(eyes);
  const dulle = cards.map((c) => c.suit === 'herz' && c.rank === '10' && trumpIndex(c, g.scheme) === 0);
  const fuchs = cards.map(isKaroAss);
  const karlchen = cards.map(isKreuzBube);
  const suitMask = [0, 0, 0, 0, 0];
  cards.forEach((_, i) => (suitMask[suit[i]!]! |= 1 << i));
  // Zwei Karten einer Hand sind gleichwertig, wenn sie gleich viele Augen haben und keine Karte der anderen
  // zwischen ihnen liegt. `span[a * n + b]`: Karten, die das verhindern; −1: nie gleichwertig.
  const span = new Int32Array(n * n).fill(-1);
  for (let a = 0; a < n; a++) {
    for (let b = 0; b < n; b++) {
      if (suit[a] !== suit[b] || points[a] !== points[b]) continue;
      if ((fuchs[a] || karlchen[a] || fuchs[b] || karlchen[b]) && !sameFace(cards[a]!, cards[b]!)) continue;
      const [lo, hi] = [Math.min(power[a]!, power[b]!), Math.max(power[a]!, power[b]!)];
      let m = 0;
      for (let c = 0; c < n; c++) if (suit[c] === suit[a] && power[c]! >= lo && power[c]! <= hi) m |= 1 << c;
      span[a * n + b] = m;
    }
  }
  const hands = [0, 0, 0, 0];
  let id = 0;
  g.hands.forEach((h, s) => h.forEach(() => (hands[s]! |= 1 << id++)));
  // Der laufende Stich.
  const table = [0, 0, 0, 0];
  const seats = [0, 0, 0, 0];
  g.plays.forEach((p, i) => {
    table[i] = id + i;
    seats[i] = p.seat;
  });
  const { sp, linear, jumps } = g;
  let left = 0;
  for (const h of g.hands) for (const c of h) left += eyes(c);
  // Je Tiefe ein eigener Bereich für die sortierte Zugliste.
  const moves = new Int8Array(32 * 12);
  const rank = new Int16Array(32 * 12);

  const beats = (c: number, best: number, led: number, trickNo: number) => {
    const p = suit[c] === 0 || suit[c] === led ? power[c]! : OFF_SUIT;
    const q = power[best]!;
    // Trümpfe liegen mit ihrer Stärke immer über den Fehlkarten.
    return p > q || (p === q && dulle[c]! && g.secondDulle && !(g.dulleExceptLast && trickNo === g.totalTricks));
  };

  /** `rest`: Augen, die noch auf den Händen sind (am Stichanfang). */
  const start = (turn: number, trickNo: number, mine: number, specials: number, rest: number, alpha: number, beta: number, depth: number): number => {
    const h = hands[turn]!;
    if (h === 0) return g.value(mine, specials);
    // Der letzte Stich ist schneller gerechnet als gemerkt.
    if ((h & (h - 1)) === 0) return play(0, turn, -1, trickNo, mine, specials, rest, alpha, beta, depth);
    const held = hands[0]! | hands[1]! | hands[2]! | hands[3]!;
    let shift = 0;
    let key: number;
    if (jumps ? jumps.every((j) => mine >= j || mine + rest < j) : linear && (mine >= linear.from || mine + rest < linear.below)) {
      shift = g.value(mine, specials);
      key = turn * 2 ** 24 + held;
    } else key = (((specials + 64) * 256 + mine) * 4 + turn) * 2 ** 24 + held;
    let known = memo.get(key);
    if (known) {
      if (known.lo + shift >= beta || known.lo === known.hi) return known.lo + shift;
      if (known.hi + shift <= alpha) return known.hi + shift;
      alpha = Math.max(alpha, known.lo + shift);
      beta = Math.min(beta, known.hi + shift);
    } else memo.set(key, (known = { lo: -Infinity, hi: Infinity }));
    const v = play(0, turn, -1, trickNo, mine, specials, rest, alpha, beta, depth);
    // Außerhalb des Fensters ist der Wert nur eine Schranke.
    if (v > alpha) known.lo = v - shift;
    if (v < beta) known.hi = v - shift;
    return v;
  };

  const lay = (c: number, count: number, turn: number, best: number, trickNo: number, mine: number, specials: number, rest: number, alpha: number, beta: number, depth: number): number => {
    table[count] = c;
    seats[count] = turn;
    const win = count === 0 || beats(c, table[best]!, suit[table[0]!]!, trickNo) ? count : best;
    if (count < 3) return play(count + 1, nextSeat(turn as Seat), win, trickNo, mine, specials, rest, alpha, beta, depth + 1);
    const w = seats[win]!;
    const own = g.mine[w]!;
    const sign = own ? 1 : -1;
    const last = trickNo === g.totalTricks;
    let e = 0;
    let s = 0;
    for (let i = 0; i < 4; i++) {
      const x = table[i]!;
      e += points[x]!;
      if (g.mine[seats[i]!] === own) continue;
      if (fuchs[x]) s += last && sp.fuchsAmSchwanz ? 2 : sp.fuchs ? 1 : 0;
      if (last && sp.karlchenGefangen && karlchen[x]) s++;
    }
    if (sp.doppelkopf && e >= 40) s++;
    if (last && sp.karlchen && karlchen[table[win]!]) s++;
    // Der Stich danach überschreibt `table` und `seats`; die Karten davor braucht nur noch dieser Stich.
    const [t0, t1, t2, s0, s1, s2] = [table[0]!, table[1]!, table[2]!, seats[0]!, seats[1]!, seats[2]!];
    const v = start(w, trickNo + 1, own ? mine + e : mine, specials + sign * s, rest - e, alpha, beta, depth + 1);
    table[0] = t0;
    table[1] = t1;
    table[2] = t2;
    seats[0] = s0;
    seats[1] = s1;
    seats[2] = s2;
    return v;
  };

  const play = (count: number, turn: number, best: number, trickNo: number, mine: number, specials: number, rest: number, alpha: number, beta: number, depth: number): number => {
    const hand = hands[turn]!;
    const led = count ? suit[table[0]!]! : -1;
    const following = count ? hand & suitMask[led]! : 0;
    const legal = following || hand;
    let others = hands[0]! | hands[1]! | hands[2]! | hands[3]!;
    others &= ~hand;
    for (let i = 0; i < count; i++) others |= 1 << table[i]!;
    // Gleichwertige Karten nur einmal, aussichtsreiche zuerst (für mehr Schnitte).
    const from = depth * 12;
    let k = 0;
    const partnerWins = count > 0 && g.mine[seats[best]!] === g.mine[turn];
    next: for (let m = legal; m; m &= m - 1) {
      const c = 31 - Math.clz32(m & -m);
      for (let i = 0; i < k; i++) {
        const between = span[moves[from + i]! * n + c]!;
        if (between !== -1 && (between & others) === 0) continue next;
      }
      let r: number;
      if (count === 0) r = suit[c] === 0 ? power[c]! - 900 : 100 * power[c]! - 300;
      else if (partnerWins) r = points[c]!;
      else r = beats(c, table[best]!, led, trickNo) ? 1000 + points[c]! : -points[c]!;
      let i = k++;
      while (i > 0 && rank[from + i - 1]! < r) {
        rank[from + i] = rank[from + i - 1]!;
        moves[from + i] = moves[from + i - 1]!;
        i--;
      }
      rank[from + i] = r;
      moves[from + i] = c;
    }
    if (g.random?.[turn]) {
      const takes = (i: number) => partnerWins && beats(moves[from + i]!, table[best]!, led, trickNo);
      let mustTake = true;
      for (let i = 0; i < k; i++) if (!takes(i)) mustTake = false;
      let sum = 0;
      let used = 0;
      for (let i = 0; i < k; i++) {
        if (!mustTake && takes(i)) continue;
        used++;
        const c = moves[from + i]!;
        hands[turn] = hand & ~(1 << c);
        // Für den Durchschnitt zählt jeder Wert genau, Schranken genügen nicht.
        sum += lay(c, count, turn, best, trickNo, mine, specials, rest, -Infinity, Infinity, depth);
      }
      hands[turn] = hand;
      return sum / used;
    }
    const maximize = g.mine[turn]!;
    let bestV = maximize ? -Infinity : Infinity;
    for (let i = 0; i < k; i++) {
      const c = moves[from + i]!;
      hands[turn] = hand & ~(1 << c);
      const v = lay(c, count, turn, best, trickNo, mine, specials, rest, alpha, beta, depth);
      if (maximize) {
        if (v > bestV) bestV = v;
        if (v > alpha) alpha = v;
      } else {
        if (v < bestV) bestV = v;
        if (v < beta) beta = v;
      }
      if (alpha >= beta) break;
    }
    hands[turn] = hand;
    return bestV;
  };

  const count = g.plays.length;
  let best = count ? 0 : -1;
  for (let i = 1; i < count; i++) if (beats(table[i]!, table[best]!, suit[table[0]!]!, g.trickNo)) best = i;
  const rest = left + g.plays.reduce((a, p) => a + eyes(p.card), 0);
  if (!g.first) return count ? play(count, g.turn, best, g.trickNo, g.base, 0, rest, -Infinity, Infinity, 0) : start(g.turn, g.trickNo, g.base, 0, rest, -Infinity, Infinity, 0);
  const c = cards.findIndex((x) => sameFace(x, g.first!) && x.copy === g.first!.copy);
  hands[g.turn] = hands[g.turn]! & ~(1 << c);
  return lay(c, count, g.turn, best, g.trickNo, g.base, 0, rest, -Infinity, Infinity, 0);
}
