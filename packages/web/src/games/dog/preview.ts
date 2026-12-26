/** Zugvorschau für Dog: wo die Figuren mit der gewählten Karte landen und wen das heimschickt. Reine Funktionen ohne React. */
import { pathCells } from './board';
import { type DogState, type Hop, type PawnRef, type Rank, boardAfter } from './engine';
import { hitNames } from './text';

export interface PreviewHop extends Hop {
  from: number;
  /** Figuren, die dieser Zug heimschickt. */
  hits: PawnRef[];
}
export interface Preview {
  /** Wege als Linien; was auf einem längeren Weg derselben Figur liegt, fehlt. */
  paths: PreviewHop[];
  /** Landefelder, solange noch keine Figur gewählt ist. */
  spots: PreviewHop[];
  /** Figuren, die einer der gezeigten Züge heimschickt. */
  hits: PawnRef[];
}

const sameRef = (a: PawnRef, b: PawnRef): boolean => a.seat === b.seat && a.pawn === b.pawn;
export const uniqueRefs = (refs: readonly PawnRef[]): PawnRef[] => refs.filter((r, i) => refs.findIndex((x) => sameRef(x, r)) === i);

/** Wen ein einzelner Zug heimschickt; bei der 7 auch alle Überholten. */
export const hitsOf = (pawns: readonly number[][], hop: Hop, rank: Rank): PawnRef[] => boardAfter(pawns, rank, { hops: [hop] }).hit;

/**
 * Vorschau für die Züge `hops` auf dem Brett `pawns`. Ohne gewählte Figur (`picked`) bekommt jeder Zug ein Landefeld; bei der 7
 * wären das bis zu 28, dort zeigen die Linien nur, wie weit jede Figur kommt.
 */
export function previewOf(pawns: readonly number[][], hops: readonly Hop[], rank: Rank, picked: boolean): Preview {
  const all = hops.map((h) => ({ ...h, from: pawns[h.seat]![h.pawn]!, hits: hitsOf(pawns, h, rank) }));
  const ways = all.map((h) => pathCells(pawns.length, h.seat, h.from, h.to, h.by));
  const covered = (i: number) => all.some((h, k) => k !== i && sameRef(h, all[i]!) && ways[k]!.length > ways[i]!.length && ways[i]!.every((c, x) => c === ways[k]![x]));
  return { paths: all.filter((_, i) => !covered(i)), spots: picked || rank === '7' ? [] : all, hits: uniqueRefs(all.flatMap((h) => h.hits)) };
}

/** Satz für die Statuszeile: Wer könnte getroffen werden? Leer, wenn niemand. */
export function hitHint(s: Pick<DogState, 'players'>, p: Preview, me: number, moves: number): string {
  if (!p.hits.length) return '';
  return ` Treffer${moves === 1 ? '' : ' möglich'}: ${hitNames(s, p.hits, me)}.`;
}
