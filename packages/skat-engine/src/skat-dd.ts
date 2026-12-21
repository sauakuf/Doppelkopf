/**
 * Löser für offene Karten („double dummy“) bei Farbspielen und Grand: Wie viele Augen bekommt der
 * Alleinspieler noch, wenn alle drei die restlichen Karten kennen und bestmöglich spielen?
 * Alpha-Beta-Suche mit Speicher je Stichanfang und gleichwertigen Karten (gleiche Augen, nichts dazwischen).
 * Der starke Computer nutzt das in seinen Stichproben, statt sie nur nach Faustregeln zu Ende zu spielen.
 */
import { type Card, createDeck, eyes, sameCard } from './cards.js';
import { isTrump, strength } from './rules.js';
import type { GameKind, Seat } from './types.js';

const DECK = createDeck();
const indexOf = (c: Card) => DECK.findIndex((d) => sameCard(d, c));

interface Tables {
  cls: number[];
  pow: number[];
  eye: number[];
  /** Je Klasse die Karten nach Stärke (aufsteigend). */
  byClass: number[][];
}

const TABLES = new Map<GameKind, Tables>();

function tables(kind: GameKind): Tables {
  let t = TABLES.get(kind);
  if (t) return t;
  const suits = ['kreuz', 'pik', 'herz', 'karo'];
  const cls = DECK.map((c) => (isTrump(c, kind) ? 4 : suits.indexOf(c.suit)));
  const pow = DECK.map((c) => strength(c, kind) + (isTrump(c, kind) ? 1000 : 0));
  const eye = DECK.map(eyes);
  const byClass = [0, 1, 2, 3, 4].map((k) => DECK.map((_, i) => i).filter((i) => cls[i] === k).sort((a, b) => pow[a]! - pow[b]!));
  t = { cls, pow, eye, byClass };
  TABLES.set(kind, t);
  return t;
}

export interface DDPosition {
  kind: GameKind;
  soloist: Seat;
  hands: readonly (readonly Card[])[];
  /** Karten des laufenden Stichs in Spielreihenfolge. */
  trick: readonly { seat: Seat; card: Card }[];
  /** Wer als Nächstes spielt. */
  turn: Seat;
}

/** Größte Zahl an Suchknoten je Lösung; danach wird abgebrochen (null). */
const NODE_LIMIT = 400_000;

/**
 * Augen, die der Alleinspieler ab hier (einschließlich des laufenden Stichs) noch bekommt, bei bestem Spiel
 * aller. Null, wenn die Suche zu groß wird.
 */
export function solveDD(p: DDPosition, window?: [number, number], budget?: { nodes: number }): number | null {
  const { cls, pow, eye, byClass } = tables(p.kind);
  const hands = [0, 0, 0];
  p.hands.forEach((h, s) => h.forEach((c) => (hands[s]! |= 1 << indexOf(c))));
  const solo = p.soloist;
  const tt = new Map<number, number>(); // Schlüssel → lo*256+hi
  let nodes = 0;
  let aborted = false;

  const trickCards: number[] = p.trick.map((x) => indexOf(x.card));
  const trickSeats: number[] = p.trick.map((x) => x.seat);

  function winnerOf(cards: number[]): number {
    let best = 0;
    for (let i = 1; i < cards.length; i++) {
      const c = cards[i]!;
      const b = cards[best]!;
      if (cls[c] === cls[b] ? pow[c]! > pow[b]! : cls[c] === 4) best = i;
    }
    return best;
  }

  /** Erlaubte, nicht gleichwertige Karten von `seat`. */
  function moves(seat: number, leadCls: number): number[] {
    const hand = hands[seat]!;
    let follow = 0;
    if (leadCls >= 0) for (const i of byClass[leadCls]!) if (hand & (1 << i)) follow |= 1 << i;
    const allowed = follow || hand;
    const others = (hands[0]! | hands[1]! | hands[2]!) & ~hand;
    const out: number[] = [];
    for (let k = 0; k < 5; k++) {
      let prev = -1;
      for (const i of byClass[k]!) {
        if (others & (1 << i)) {
          prev = -1;
          continue;
        }
        if (!(allowed & (1 << i))) continue;
        // Gleichwertig mit der vorigen eigenen Karte: gleiche Augen, kein fremde Karte dazwischen.
        if (prev >= 0 && eye[prev] === eye[i]) continue;
        prev = i;
        out.push(i);
      }
    }
    return out;
  }

  function search(seat: number, alpha: number, beta: number): number {
    if (aborted) return 0;
    if (++nodes > NODE_LIMIT || (budget && --budget.nodes < 0)) {
      aborted = true;
      return 0;
    }
    const remaining = hands[0]! | hands[1]! | hands[2]!;
    if (remaining === 0 && trickCards.length === 0) return 0;
    let key = -1;
    if (trickCards.length === 0) {
      key = (remaining >>> 0) * 4 + seat;
      const e = tt.get(key);
      if (e !== undefined) {
        const lo = e >> 8;
        const hi = e & 255;
        if (lo >= beta) return lo;
        if (hi <= alpha) return hi;
        if (lo === hi) return lo;
        alpha = Math.max(alpha, lo);
        beta = Math.min(beta, hi);
      }
    }
    const a0 = alpha;
    const b0 = beta;
    const max = seat === solo;
    const leadCls = trickCards.length ? cls[trickCards[0]!]! : -1;
    const ms = moves(seat, leadCls);
    // Reihenfolge: augenreiche und starke Karten zuerst.
    ms.sort((a, b) => eye[b]! - eye[a]! || pow[b]! - pow[a]!);
    let best = max ? -1 : 999;
    for (const m of ms) {
      hands[seat]! &= ~(1 << m);
      trickCards.push(m);
      trickSeats.push(seat);
      let v: number;
      if (trickCards.length === 3) {
        const w = trickSeats[winnerOf(trickCards)]!;
        const pts = eye[trickCards[0]!]! + eye[trickCards[1]!]! + eye[trickCards[2]!]!;
        const saved = trickCards.splice(0, 3);
        const savedSeats = trickSeats.splice(0, 3);
        const gain = w === solo ? pts : 0;
        v = gain + search(w, alpha - gain, beta - gain);
        trickCards.push(...saved);
        trickSeats.push(...savedSeats);
      } else {
        v = search((seat + 1) % 3, alpha, beta);
      }
      trickCards.pop();
      trickSeats.pop();
      hands[seat]! |= 1 << m;
      if (max) {
        if (v > best) best = v;
        if (best > alpha) alpha = best;
      } else {
        if (v < best) best = v;
        if (best < beta) beta = best;
      }
      if (alpha >= beta) break;
    }
    if (key >= 0 && !aborted) {
      const e = tt.get(key);
      let lo = e !== undefined ? e >> 8 : 0;
      let hi = e !== undefined ? e & 255 : 255;
      if (best <= a0) hi = Math.min(hi, best);
      else if (best >= b0) lo = Math.max(lo, best);
      else lo = hi = best;
      tt.set(key, lo * 256 + hi);
    }
    return best;
  }

  const v = search(p.turn, window ? window[0] : -1, window ? window[1] : 121);
  return aborted ? null : v;
}

/**
 * Bekommt der Alleinspieler ab hier noch mindestens `target` Augen? Viel schneller als die genaue Zahl.
 * Null, wenn die Suche zu groß wird.
 */
export function ddAtLeast(p: DDPosition, target: number, budget?: { nodes: number }): boolean | null {
  if (target <= 0) return true;
  if (target > 120) return false;
  const v = solveDD(p, [target - 1, target], budget);
  return v === null ? null : v >= target;
}
