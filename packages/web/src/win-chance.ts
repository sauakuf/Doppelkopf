import { type GameState, type Seat, type SoloKind, createRng, gameEstimate } from '@doppelkopf/engine';

export type ChoiceKind = SoloKind | 'gesund';
export type Chances = Partial<Record<ChoiceKind, number>>;

/**
 * Geschätzte Gewinnchance je Spielwahl unter guten Spielern. Kennt nur die eigenen Karten: die übrigen werden
 * zufällig verteilt und mit starken Gegnern ausgespielt.
 */
export function soloChances(state: GameState, seat: Seat, kinds: ChoiceKind[], samples = 80): Chances {
  const out: Chances = {};
  for (const k of kinds) out[k] = gameEstimate(state, seat, k, samples, createRng(7), undefined, true).win;
  return out;
}
