import { type Card, type Face, type Rank, type Suit, type TrumpScheme, isTrump, sortHand } from '@doppelkopf/engine';

/** Kartenbild ohne Exemplar, z. B. "herz-10". */
export type FaceId = string;
const faceId = (c: Face): FaceId => `${c.suit}-${c.rank}`;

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

/**
 * Wie die Fehlkarten (alles außer Trumpf) sortiert werden:
 * `farbe` = Standard, nach Farben gruppiert; `wert` = farbenübergreifend nach Wert
 * (erst alle Asse, dann alle Zehnen, Könige …). Trümpfe bleiben in beiden Fällen vorn.
 */
export type SideSort = 'farbe' | 'wert';
export const SIDE_SORTS: readonly { id: SideSort; name: string; text: string }[] = [
  { id: 'farbe', name: 'Nach Farbe', text: 'Fehlkarten nach Farben gruppiert (Standard)' },
  { id: 'wert', name: 'Nach Wert', text: 'Fehlkarten farbenübergreifend: erst alle Asse, dann Zehnen, Könige …' },
];

/** Wertfolge der Fehlkarten, von hoch nach niedrig. */
const SIDE_RANKS: readonly Rank[] = ['A', '10', 'K', 'D', 'B', '9'];

/**
 * Sortiert die Fehlkarten einer schon sortierten Hand farbenübergreifend nach Wert.
 * Trümpfe (und Schweine) behalten Platz und Reihenfolge vorn; bei gleichem Wert
 * entscheidet die Farbreihenfolge der bisherigen Sortierung.
 */
function sideByRank(sorted: readonly Card[], scheme: TrumpScheme, promoted: readonly Face[]): Card[] {
  const isFront = (c: Card) => isTrump(c, scheme) || promoted.some((p) => p.suit === c.suit && p.rank === c.rank);
  const front = sorted.filter(isFront);
  const side = sorted.filter((c) => !isFront(c));
  const suits: Suit[] = [];
  for (const c of side) if (!suits.includes(c.suit)) suits.push(c.suit);
  const key = (c: Card) => SIDE_RANKS.indexOf(c.rank) * 10 + suits.indexOf(c.suit);
  return [...front, ...side.slice().sort((a, b) => key(a) - key(b) || a.copy - b.copy)];
}

/**
 * Eigene Hand sortieren: im Normalspiel (auch Hochzeit, Armut) nach der eigenen Reihenfolge,
 * im Solo nach den Trümpfen des Solos; Fehlkarten je nach Einstellung nach Farbe oder Wert.
 */
export function sortOwnHand(
  hand: readonly Card[],
  opts: { solo: boolean; scheme: TrumpScheme; order: readonly FaceId[]; promoted: readonly Face[]; sideSort: SideSort },
): Card[] {
  const sorted = opts.solo ? sortHand(hand, opts.scheme, opts.promoted) : sortByOrder(hand, opts.order, opts.promoted);
  return opts.sideSort === 'wert' ? sideByRank(sorted, opts.scheme, opts.promoted) : sorted;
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

/** Spiele neben Doppelkopf: Fehlkarten einer fertig sortierten Hand farbenübergreifend nach Wert ordnen (`ranks` von hoch nach niedrig). */
export function sideByValue<C extends { suit: string; rank: string }>(sorted: readonly C[], isTrump: (c: C) => boolean, ranks: readonly string[]): C[] {
  const side = sorted.filter((c) => !isTrump(c));
  const suits = [...new Set(side.map((c) => c.suit))];
  const key = (c: C) => ranks.indexOf(c.rank) * 10 + suits.indexOf(c.suit);
  return [...sorted.filter(isTrump), ...side.sort((a, b) => key(a) - key(b))];
}
