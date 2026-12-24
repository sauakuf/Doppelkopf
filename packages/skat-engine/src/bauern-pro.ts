/**
 * Die starken Computer für Bauernskat. Verdeckte Karten kennt beim Bauernskat keiner der beiden; sie werden zufällig verteilt.
 * In jeder dieser Verteilungen wird das Spiel mit offenen Karten bis zum Ende ausgerechnet („profi“ ab der ersten Karte,
 * „schwer“ erst gegen Ende, vorher mit Probespielen nach Faustregeln).
 */
import { shuffle } from '@doppelkopf/core';
import { type BauernKind, type BauernSeat, type BauernState, BAUERN_TRICKS, cardsBeforeDeclaration, legalBauernDeclarations, otherBauernSeat } from './bauernskat.js';
import { type BauernSimKind, type BauernWorld, bauernMoves, bauernNodes, bauernTable, bitOf, cloneBauernWorld, newBauernSearch, playBauern, playOutBauern, solveBauern } from './bauern-sim.js';
import { type Card, cardId, createDeck } from './cards.js';
import { BASE_VALUE, matadors } from './rules.js';

export interface BauernTuning {
  /** Verteilungen, die genau ausgerechnet werden. */
  worlds: number;
  /** Ab so vielen restlichen Stichen wird genau gerechnet. */
  exact: number;
  /** So viele Stellungen je Zug, dann ist Schluss (gleich viel Arbeit auf jedem Gerät, deshalb immer derselbe Zug). */
  nodes: number;
  /** Probespiele nach Faustregeln, solange nicht genau gerechnet wird. */
  rollouts: number;
  /** Verteilungen beim Ansagen und für Kontra. */
  bid: number;
}
export const BAUERN_TUNING: Record<'schwer' | 'profi', BauernTuning> = {
  schwer: { worlds: 20, exact: 7, nodes: 1e6, rollouts: 150, bid: 200 },
  profi: { worlds: 60, exact: 16, nodes: 2e6, rollouts: 300, bid: 400 },
};

/** Alles, was offen liegt oder schon gespielt ist. */
function unknownCards(s: BauernState): Card[] {
  const known = new Set<string>();
  for (const p of [...s.tricks.flatMap((t) => t.plays), ...(s.currentTrick?.plays ?? [])]) known.add(cardId(p.card));
  for (const st of s.stacks.flat()) {
    if (st.top) known.add(cardId(st.top));
    else if (st.bottom && st.bottomOpen) known.add(cardId(st.bottom));
  }
  return createDeck().filter((c) => !known.has(cardId(c)));
}

/** Eine Probewelt: die verdeckten Karten zufällig aus `unknown`. */
export function bauernWorld(s: BauernState, unknown: readonly Card[], rng: () => number): BauernWorld {
  const t = bauernTable(s.kind!);
  const at = (c: Card) => t.index.get(cardId(c))!;
  const pool = shuffle(unknown, rng);
  const under = new Int8Array(32).fill(-1);
  const open: [number, number] = [0, 0];
  let freed = -1;
  s.stacks.forEach((side, seat) => {
    for (const st of side) {
      const below = !st.bottom ? -1 : at(st.bottomOpen ? st.bottom : pool.pop()!);
      if (st.top) {
        open[seat]! |= 1 << at(st.top);
        under[at(st.top)] = below;
      } else if (st.bottom && st.bottomOpen) open[seat]! |= 1 << below;
      else if (st.bottom) freed = below;
    }
  });
  const eyes: [number, number] = [0, 0];
  const tricks: [number, number] = [0, 0];
  for (const x of s.tricks) {
    eyes[x.winner] += x.eyes;
    tricks[x.winner]++;
  }
  const led = s.currentTrick?.plays[0];
  return { t, open, under, turn: s.turn!, led: led ? at(led.card) : -1, eyes, tricks, nullSeat: s.kind === 'null' ? s.declarer : null, freed };
}

/** Wert der Augen von Sitz 0 am Ende für Sitz 0: Spielgewinn in Spielwerten, dazu ein kleiner Anteil für die Augen. */
function worth(s: BauernState, eyes0: number): number {
  if (s.kind === 'null') return eyes0 ? 1 : -1;
  if (s.kind === 'ramsch') return (eyes0 > 60 ? -eyes0 : eyes0 < 60 ? 120 - eyes0 : 0) / 60;
  const mine = s.declarer === 0 ? eyes0 : 120 - eyes0;
  const won = mine >= 61;
  const low = won ? 120 - mine : mine;
  const step = low === 0 ? 2 : low <= 30 ? 1 : 0;
  const simple = s.config.rules.scoring === 'einfach';
  const v = simple ? (mine === 60 ? 0 : (won ? 1 : -1) * (2 + step) * 0.5) : (won ? 1 : -2) * 2 ** step;
  return (s.declarer === 0 ? v : -v) + (eyes0 - 60) / 400;
}

/** Grenzen der Augen von Sitz 0, an denen sich das Ergebnis ändert (ohne „schwarz“). */
const steps = (s: BauernState): number[] => (s.kind === 'null' ? [1] : s.kind === 'ramsch' ? [61] : s.declarer === 0 ? [31, 61, 90] : [31, 60, 90]);

/** Wert für Sitz 0. Früh im Spiel nur, zwischen welchen Grenzen es endet: Das geht viel schneller als die genauen Augen. */
function solved(s: BauernState, w: BauernWorld, rest: number, nodes: number): number | null {
  if (rest <= 11 || s.kind === 'null') {
    const v = solveBauern(w, nodes);
    return v < 0 ? null : worth(s, v);
  }
  const at = steps(s);
  const reach = (x: number): boolean | null => {
    const v = solveBauern(w, nodes, x - 1, x);
    return v < 0 ? null : v >= x;
  };
  const mid = at.length >> 1;
  const main = reach(at[mid]!);
  if (main === null) return null;
  const typical = (i: number) => worth(s, [18, 46, 75, 100][at.length === 1 ? i + 1 : i]!);
  if (at.length === 1) return typical(main ? 1 : 0);
  const side = reach(at[main ? 2 : 0]!);
  return side === null ? null : typical(main ? (side ? 3 : 2) : side ? 1 : 0);
}

export function proBauernPlay(s: BauernState, tune: BauernTuning, rng: () => number): Card {
  const unknown = unknownCards(s);
  const seat = s.turn!;
  const sign = seat === 0 ? 1 : -1;
  const first = bauernWorld(s, unknown, rng);
  const moves: number[] = [];
  for (let m = bauernMoves(first); m; m &= m - 1) moves.push(bitOf(m));
  if (moves.length === 1) return first.t.cards[moves[0]!]!;
  const sums = moves.map(() => 0);
  const rest = BAUERN_TRICKS - s.tricks.length;
  let left = tune.nodes;
  let done = 0;
  // Ohne verdeckte Karten gibt es nur eine Welt.
  const worlds = unknown.length ? tune.worlds : 1;
  for (let i = 0; rest <= tune.exact && i < worlds && left > 0; i++) {
    const w = bauernWorld(s, unknown, rng);
    newBauernSearch();
    const values: number[] = [];
    for (const c of moves) {
      const n = cloneBauernWorld(w);
      playBauern(n, c);
      const v = solved(s, n, rest, Math.max(1, left));
      left -= bauernNodes(); // auch abgebrochene Rechnungen zählen
      if (v === null) break;
      values.push(v * sign);
    }
    if (values.length < moves.length) continue;
    values.forEach((v, j) => (sums[j]! += v));
    done++;
  }
  // Reicht die Zeit nicht für genug genaue Welten, entscheiden die Probespiele mit.
  if (done < Math.min(4, worlds)) {
    for (let i = 0; i < tune.rollouts; i++) {
      const w = bauernWorld(s, unknown, rng);
      moves.forEach((c, j) => {
        const n = cloneBauernWorld(w);
        playBauern(n, c);
        sums[j]! += (sign * worth(s, rolled(playOutBauern(n)))) / 20;
      });
    }
  }
  let best = 0;
  const { eyes } = first.t;
  const score = (j: number) => sums[j]! - eyes[moves[j]!]! / 1e5 - moves[j]! / 1e6;
  for (let j = 1; j < moves.length; j++) if (score(j) > score(best)) best = j;
  return first.t.cards[moves[best]!]!;
}

const rolled = (w: BauernWorld): number => (w.nullSeat === null ? w.eyes[0] : (w.nullSeat === 0) === (w.tricks[w.nullSeat] === 0) ? 1 : 0);

/** Punkte des Ansagers minus Punkte des Gegners (ohne Kontra) nach einem Probespiel. */
function declarerScore(s: BauernState, kind: BauernSimKind, declarer: BauernSeat, w: BauernWorld, all16: readonly Card[]): number {
  const simple = s.config.rules.scoring === 'einfach';
  if (kind === 'ramsch') return 0;
  if (kind === 'null') return w.tricks[declarer] === 0 ? (simple ? 2 : 23) : simple ? -2 : -46;
  const mine = w.eyes[declarer];
  const won = mine >= 61;
  const loser = won ? otherBauernSeat(declarer) : declarer;
  const step = w.tricks[loser] === 0 ? 2 : w.eyes[loser] <= 30 ? 1 : 0;
  if (simple) return mine === 60 ? 0 : (won ? 1 : -1) * (2 + step);
  return (Math.abs(matadors(all16, kind)) + 1) * BASE_VALUE[kind] * 2 ** step * (won ? 1 : -2);
}

/**
 * Erwartete Punkte je Ansage, wenn erst die ersten vier offenen Karten beider Seiten liegen (so zeigt es auch der Tisch).
 */
export function estimateBauernKinds(s: BauernState, seat: BauernSeat, samples: number, rng: () => number): { kind: BauernKind; value: number }[] {
  const own = cardsBeforeDeclaration(s, seat);
  const other = cardsBeforeDeclaration(s, otherBauernSeat(seat));
  const rest = createDeck().filter((c) => ![...own, ...other].some((x) => cardId(x) === cardId(c)));
  const kinds = legalBauernDeclarations(s);
  const sums = kinds.map(() => 0);
  for (let i = 0; i < samples; i++) {
    const pool = shuffle(rest, rng);
    const mine = [...own, ...pool.slice(0, 4)];
    const below = pool.slice(4, 12);
    const theirs = [...other, ...pool.slice(12, 24)];
    kinds.forEach((kind, k) => {
      const t = bauernTable(kind);
      const at = (c: Card) => t.index.get(cardId(c))!;
      const under = new Int8Array(32).fill(-1);
      const open: [number, number] = [0, 0];
      const lay = (who: BauernSeat, tops: readonly Card[], bottoms: readonly Card[]) =>
        tops.forEach((c, j) => {
          open[who] |= 1 << at(c);
          under[at(c)] = at(bottoms[j]!);
        });
      lay(seat, mine, below);
      lay(otherBauernSeat(seat), theirs.slice(0, 8), theirs.slice(8));
      const w = playOutBauern({ t, open, under, turn: seat, led: -1, eyes: [0, 0], tricks: [0, 0], nullSeat: kind === 'null' ? seat : null, freed: -1 });
      sums[k]! += declarerScore(s, kind, seat, w, [...mine, ...below]);
    });
  }
  return kinds.map((kind, k) => ({ kind, value: sums[k]! / samples }));
}

/** Erwartete Punkte des Ansagers (ohne Kontra) vor der ersten Karte, wenn die Auslage beider offen ist. */
export function estimateBauernGame(s: BauernState, samples: number, rng: () => number): number {
  const unknown = unknownCards(s);
  let sum = 0;
  for (let i = 0; i < samples; i++) {
    const w = bauernWorld(s, unknown, rng);
    const d = s.declarer!;
    const all: Card[] = [];
    for (let m = w.open[d]; m; m &= m - 1) {
      const c = bitOf(m);
      all.push(w.t.cards[c]!, w.t.cards[w.under[c]!]!);
    }
    sum += declarerScore(s, s.kind!, d, playOutBauern(w), all);
  }
  return sum / samples;
}
