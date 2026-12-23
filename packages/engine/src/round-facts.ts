import { type GameReport, replayReport } from './report.js';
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
  /** Eigene Schweine, die im Spiel gegolten haben. */
  schweine: SchweinLevel[];
  /** Höchste eigene Ansage: 0 = Re/Kontra … 4 = schwarz, -1 = keine. */
  announced: number;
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
        schweine: state.schweine.filter((s) => s.holder === seat).map((s) => s.level),
        announced: report.actions.reduce((m, a) => (a.type === 'announce' && a.seat === seat ? Math.max(m, levelIndex(a.level)) : m), -1),
      };
    }),
  };
}
