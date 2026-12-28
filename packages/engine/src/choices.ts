/** Entscheidungen eines Spielers für die Auswertung, ohne die Computergegner selbst: So muss die Oberfläche sie nicht mitladen. */
import { distinctFaces, parseCardId, sameFace } from './cards.js';
import { applyAction, createGame, legalPlays } from './game.js';
import type { AnnouncementLevel, GameState, Seat } from './types.js';

/** Eine Stelle, an der der Spieler eine Wahl hatte: der Stand davor und die gelegte Karte. */
export interface ChoiceMove {
  state: GameState;
  card: string;
}

/** Alle Karten von `seat`, bei denen es mehr als eine Möglichkeit gab (falsch bedient zählt mit). Die übrigen legt jeder gleich. */
export function choiceMoves(game: GameState, seat: Seat): ChoiceMove[] {
  let s = createGame(game.config, game.initialHands);
  const out: ChoiceMove[] = [];
  for (const a of game.actions) {
    if (a.type === 'play' && a.seat === seat) {
      const faces = distinctFaces(legalPlays(s));
      if (faces.length > 1 || !faces.some((c) => sameFace(c, parseCardId(a.card)))) out.push({ state: s, card: a.card });
    }
    s = applyAction(s, a);
  }
  return out;
}

/** Eine Karte im Vergleich zum Meister. */
export interface MasterCompare {
  /** Stichnummer (ab 1). */
  trick: number;
  played: string;
  /** Karte des Meisters; null, wenn er dieselbe gelegt hätte. */
  best: string | null;
  /**
   * Wie viele Spielpunkte die eigene Karte im Schnitt weniger bringt (0 bei gleicher Karte, im Bockspiel doppelt); null: lässt
   * sich nicht schätzen (falsch bedient, Abstechen mit einem höheren Schwein).
   */
  loss: number | null;
  /** So viele Augen mehr hätte die eigene Partei mit der Karte des Meisters im Schnitt am Ende (auch negativ); 0 bei gleicher Karte, null wie `loss`. */
  eyes: number | null;
}

/** Unter so vielen Spielpunkten gilt eine andere Karte als gleich gut (oft kostet sie genau nichts, etwa mit lauter sicheren Stichen auf der Hand). */
const EQUAL_LOSS = 0.05;

/** So gut wie der Meister: dieselbe Karte oder eine, die nichts kostet. */
export const asGoodAsMaster = (x: MasterCompare): boolean => !x.best || (x.loss !== null && x.loss < EQUAL_LOSS);

/**
 * Ab dieser Aussicht lohnt sich eine Ansage. Re und Kontra erhöhen nur den Einsatz; eine verfehlte Absage verliert
 * dagegen das ganze Spiel. Gemessen mit `scripts/announce-review.ts`, siehe README.
 */
export const announcementWorth = (level: AnnouncementLevel): number => (level === 're-kontra' ? 0.5 : 0.7);
