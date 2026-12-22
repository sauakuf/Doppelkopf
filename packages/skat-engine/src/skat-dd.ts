/**
 * Löser für offene Karten („double dummy“) bei Farbspielen und Grand: Wie viele Augen bekommt der
 * Alleinspieler noch, wenn alle drei die restlichen Karten kennen und bestmöglich spielen?
 * Hülle um `skat-solver.ts` für Kartenobjekte. Die starken Computer nutzen das in ihren Stichproben.
 */
import type { Card } from './cards.js';
import { Solver, cardKey, kindTables } from './skat-solver.js';
import type { GameKind, Seat } from './types.js';

export interface DDPosition {
  kind: GameKind;
  soloist: Seat;
  hands: readonly (readonly Card[])[];
  /** Karten des laufenden Stichs in Spielreihenfolge. */
  trick: readonly { seat: Seat; card: Card }[];
  /** Wer als Nächstes spielt. */
  turn: Seat;
}

const SOLVERS = new Map<GameKind, Solver>();

function loaded(p: DDPosition): { solver: Solver; trick: number[] } {
  const t = kindTables(p.kind);
  const code = (c: Card) => t.codeOf[cardKey(c)]!;
  let solver = SOLVERS.get(p.kind);
  if (!solver) SOLVERS.set(p.kind, (solver = new Solver(p.kind)));
  solver.load(p.hands.map((h) => h.map(code)), [p.soloist]);
  return { solver, trick: p.trick.map((x) => code(x.card)) };
}

/** Augen, die der Alleinspieler ab hier (einschließlich des laufenden Stichs) noch bekommt, bei bestem Spiel aller. */
export function solveDD(p: DDPosition): number {
  const { solver, trick } = loaded(p);
  let lo = 0;
  let hi = 120;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (solver.atLeast(mid, p.turn, trick)) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * Bekommt der Alleinspieler ab hier noch mindestens `target` Augen? Viel schneller als die genaue Zahl.
 * Null, wenn die Suche zu groß wird (`budget` zählt die verbrauchten Suchknoten herunter).
 */
export function ddAtLeast(p: DDPosition, target: number, budget?: { nodes: number }): boolean | null {
  if (target <= 0) return true;
  if (target > 120) return false;
  const { solver, trick } = loaded(p);
  const r = solver.atLeast(target, p.turn, trick, budget?.nodes ?? Infinity);
  if (budget) budget.nodes -= solver.nodes;
  return r;
}
