import type { Card } from './cards.js';
import { type SoloKind, trumpIndex, trumpOrder } from './rules.js';
import type { GameState } from './types.js';

/** Ein Pflichtsolo in diesem letzten Anteil der Runde gilt als erzwungen. */
const PFLICHT_LATE_SHARE = 0.25;

/**
 * Ein Pflichtsolo im letzten Viertel der Runde (oder eine Vorführung) wird oft mit mäßigem Blatt
 * gespielt: dann gibt es keinen Grund, ein starkes Blatt anzunehmen.
 */
export function soloForced(state: GameState): boolean {
  const c = state.contract;
  if (c?.type !== 'solo') return false;
  const { dealsLeft, totalDeals } = state.config;
  return !!c.vorgefuehrt || (!!c.pflicht && dealsLeft !== undefined && totalDeals !== undefined && dealsLeft < totalDeals * PFLICHT_LATE_SHARE);
}

/** Bewertet ein Solo für diese Hand: grob die Zahl der erwarteten Stiche. */
export function soloValue(hand: readonly Card[], kind: SoloKind): number {
  const order = trumpOrder(kind);
  const trumps = hand.filter((c) => trumpIndex(c, kind) >= 0);
  let v = 0;
  // Trümpfe: hohe zählen voll, mittlere halb, Länge bringt zusätzlich Stiche.
  for (const c of trumps) {
    const i = trumpIndex(c, kind);
    v += i < Math.max(2, order.length * 0.25) ? 1 : i < order.length * 0.6 ? 0.6 : 0.35;
  }
  if (order.length > 0) v += Math.max(0, trumps.length - 5) * 0.4;
  // Fehlfarben: Asse sind Stiche, Zehn mit Ass auch; jede weitere Karte ohne Schutz ist ein Verlierer.
  for (const suit of ['kreuz', 'pik', 'herz', 'karo'] as const) {
    const side = hand.filter((c) => c.suit === suit && trumpIndex(c, kind) < 0);
    const aces = side.filter((c) => c.rank === 'A').length;
    const tens = side.filter((c) => c.rank === '10').length;
    v += aces * 0.9 + (aces > 0 ? Math.min(tens, aces) * 0.5 : 0);
    const losers = Math.max(0, side.length - aces - (aces > 0 ? Math.min(tens, aces) : 0));
    v -= losers * (order.length === 0 ? 0.8 : 0.45);
  }
  return v;
}
