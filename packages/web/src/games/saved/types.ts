/**
 * Gespeicherte Blätter der Spiele außer Doppelkopf: das gemeinsame Format. Doppelkopf hat sein eigenes, älteres
 * (`SharedGame`, siehe ../../saved-hands.ts); beide liegen im selben Speicher und unterscheiden sich an `kind`.
 */
import type { SharedGame } from '../../share';
import { sha256Hex } from '../../sha256';
import type { SkatDeck } from '../skat/card-names';

export const HAND_KINDS = ['skat', 'bauernskat', 'schafkopf', 'stiche', 'maumau', 'schwimmen', 'romme'] as const;
export type HandKind = (typeof HAND_KINDS)[number];

/** Ein Zug, wie ihn jedes Spiel kennt; der Rest hängt vom Spiel ab. */
export interface Move {
  type: string;
  seat: number;
}

/** Ein beendetes Spiel zum Nachspielen, immer so gedreht, dass der Mensch auf Platz 0 sitzt. */
export interface GameHand<Start = unknown> {
  v: 1;
  kind: HandKind;
  /** Namen der Karten in den Texten der Liste. */
  deck: SkatDeck;
  /** Je Platz; beim Skat zu viert dahinter, wer ausgesetzt hat. */
  names: string[];
  /** Stärke der Computer je Platz, null bei Menschen. */
  levels: (string | null)[];
  /** Regeln und Karten, je nach Spiel (siehe hand.ts). */
  start: Start;
  actions: Move[];
}

/** Eine Zeile der Liste. */
export interface GameHandSummary {
  id: string;
  t: number;
  game: HandKind;
  title: string;
  text: string;
  score: string;
  /** Die anderen am Tisch. */
  others: string[];
  /** Ergebnisse der weiteren Versuche, das neueste zuletzt. */
  tries: string[];
}

export type AnyGame = SharedGame | GameHand;
export const isGameHand = (g: AnyGame): g is GameHand => 'kind' in g;
/** Zu welchem Spiel das Blatt gehört. */
export const handKindOf = (g: AnyGame): HandKind | 'doppelkopf' => (isGameHand(g) ? g.kind : 'doppelkopf');

/** Dasselbe Spiel bekommt immer dieselbe Kennung. */
export const gameHandId = async (h: GameHand): Promise<string> => (await sha256Hex(JSON.stringify([h.kind, h.start, h.actions]))).slice(0, 20);
