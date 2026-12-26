import { trumpScheme } from './game.js';
import { type GameReport, replayReport } from './report.js';
import { isKaroAss, isTrump } from './rules.js';
import { type Party, type SchweinLevel, type Seat, SEATS, levelIndex } from './types.js';

/** Was ein Sitz in einem Spiel geleistet hat. */
export interface SeatFacts {
  party: Party;
  /** Gewonnen; null, wenn niemand gewonnen hat. */
  won: boolean | null;
  /** Augen der eigenen Partei. */
  eyes: number;
  /** Gefangene Füchse, wie abgerechnet (auch am Schwanz), gezählt für den, der den Stich gemacht hat. */
  foxes: number;
  /** Stiche mit mindestens 40 Augen, wie abgerechnet. */
  doppelkopf: number;
  /** Letzter Stich mit dem Kreuz Buben gewonnen, wie abgerechnet. */
  karlchen: boolean;
  /** Den Kreuz Buben der Gegner im letzten Stich gefangen, wie abgerechnet. */
  karlchenCaught: boolean;
  /** Letzter Stich mit dem eigenen Fuchs gewonnen (Karo Ass als Trumpf, kein Schwein). */
  foxLast: boolean;
  /** Eigene Schweine, die im Spiel gegolten haben. */
  schweine: SchweinLevel[];
  /** Höchste eigene Ansage: 0 = Re/Kontra … 4 = schwarz, -1 = keine. */
  announced: number;
  /** Höchste gegnerische Ansage, auf die der Spieler selbst mit Re oder Kontra geantwortet hat (Stufen wie `announced`). */
  replied: number;
}

export interface RoundFacts {
  /** Schweinestufen, die im Spiel gegolten haben, egal bei wem. */
  schweine: SchweinLevel[];
  /** Je Sitz 0–3. */
  seats: SeatFacts[];
}

/**
 * Besonderheiten eines Spiels aus seinem Bericht, je Sitz. Null, wenn nicht gespielt wurde, das Spiel abgebrochen
 * wurde oder der Bericht aus einer Version mit anderen Regeln stammt und sich nicht mehr nachspielen lässt.
 */
export function roundFacts(report: GameReport): RoundFacts | null {
  const { result } = report;
  if (result.scoring === 'kein-spiel' || result.aborted) return null;
  let state;
  try {
    state = replayReport(report);
  } catch {
    return null;
  }
  const made = (seat: Seat, ...keys: string[]) => result.items.filter((it) => keys.includes(it.key) && it.trickNumber && state.tricks[it.trickNumber - 1]?.winner === seat).length;
  const calls = report.actions.flatMap((a) => (a.type === 'announce' ? [a] : []));
  const foesBefore = (seat: Seat) => {
    const own = calls.findIndex((a) => a.seat === seat && a.level === 're-kontra');
    return calls.slice(0, Math.max(0, own)).reduce((m, a) => (result.parties[a.seat] !== result.parties[seat] ? Math.max(m, levelIndex(a.level)) : m), -1);
  };
  const last = state.tricks.at(-1);
  const fox = last?.plays.find((p) => p.seat === last.winner && isKaroAss(p.card) && isTrump(p.card, trumpScheme(state)) && !state.schweine.some((s) => s.suit === p.card.suit && s.rank === p.card.rank));
  return {
    schweine: state.schweine.map((s) => s.level),
    seats: SEATS.map((seat) => {
      const party = result.parties[seat];
      return {
        party,
        won: result.winner === null ? null : result.winner === party,
        eyes: result.eyes[party],
        foxes: made(seat, 'fuchs', 'fuchs-am-schwanz'),
        doppelkopf: made(seat, 'doppelkopf'),
        karlchen: made(seat, 'karlchen') > 0,
        karlchenCaught: made(seat, 'karlchen-gefangen') > 0,
        foxLast: fox?.seat === seat,
        schweine: state.schweine.filter((s) => s.holder === seat).map((s) => s.level),
        announced: report.actions.reduce((m, a) => (a.type === 'announce' && a.seat === seat ? Math.max(m, levelIndex(a.level)) : m), -1),
        replied: foesBefore(seat),
      };
    }),
  };
}
