import type { Card, Face, Rank, Suit } from '@doppelkopf/engine';

/** Kartenbild ohne Exemplar, z. B. "herz-10". */
export type FaceId = string;
export const faceId = (c: Face): FaceId => `${c.suit}-${c.rank}`;

const QUEENS_JACKS_SUITS: Suit[] = ['kreuz', 'pik', 'herz', 'karo'];
const side = (suit: Suit, ranks: Rank[]): FaceId[] => ranks.map((r) => `${suit}-${r}`);

/**
 * Standardsortierung im Normalspiel: Herz 10, Damen, Buben (je Kreuz, Pik, Herz, Karo),
 * dann Karo, Kreuz, Herz, Pik jeweils Ass, 10, König, Neun.
 */
export const DEFAULT_NORMAL_ORDER: readonly FaceId[] = [
  'herz-10',
  ...QUEENS_JACKS_SUITS.map((s) => `${s}-D`),
  ...QUEENS_JACKS_SUITS.map((s) => `${s}-B`),
  ...side('karo', ['A', '10', 'K', '9']),
  ...side('kreuz', ['A', '10', 'K', '9']),
  ...side('herz', ['A', 'K', '9']),
  ...side('pik', ['A', '10', 'K', '9']),
];

/** Ergänzt eine gespeicherte Reihenfolge um fehlende Karten und entfernt unbekannte. */
export function normalizeOrder(order: readonly string[] | undefined): FaceId[] {
  const valid = new Set(DEFAULT_NORMAL_ORDER);
  const out = (order ?? []).filter((f, i, a) => valid.has(f) && a.indexOf(f) === i);
  for (const f of DEFAULT_NORMAL_ORDER) if (!out.includes(f)) out.push(f);
  return out;
}

/** Sortiert eine Hand nach der Reihenfolge des Spielers; Schweine stehen immer vorn. */
export function sortByOrder(hand: readonly Card[], order: readonly FaceId[], promoted: readonly Face[]): Card[] {
  const key = (c: Card) => {
    const p = promoted.findIndex((x) => x.suit === c.suit && x.rank === c.rank);
    return p >= 0 ? -100 + p : order.indexOf(faceId(c));
  };
  return hand.slice().sort((a, b) => key(a) - key(b) || a.copy - b.copy);
}

/** Verschiebt `id` in `list` an die Stelle von `target`. */
export function moveTo<T>(list: readonly T[], id: T, target: T): T[] {
  const from = list.indexOf(id);
  const to = list.indexOf(target);
  if (from < 0 || to < 0 || from === to) return list.slice();
  const out = list.slice();
  out.splice(from, 1);
  out.splice(to, 0, id);
  return out;
}
