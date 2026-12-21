import { type RatingEntry, type Ratings, applyRating, rateTable, ratingKey } from '@doppelkopf/core';
import type { SessionState } from './session.js';

// Formel und Tabellenwertung sind spielunabhängig und liegen in @doppelkopf/core.
export {
  MIN_OWN_SHARE,
  RATING_START,
  RATING_TUNING,
  type RatingEntry,
  type RatingInput,
  type Ratings,
  applyRating,
  migrateComputerKeys,
  rateTable,
  ratingChange,
  ratingKey,
} from '@doppelkopf/core';


/** Je Teilnehmer der Anteil der gewerteten Spiele, die er selbst (ohne Computer-Vertretung) gespielt hat. */
export function ownShares(s: SessionState): number[] {
  const games = s.games.filter((g) => g.report.result.scoring !== 'kein-spiel');
  return s.players.map((_, i) => {
    // Ab 5 Teilnehmern zählen nur die Spiele, in denen er nicht ausgesetzt hat.
    const deals = games.filter((g) => g.seatPlayers.includes(i)).length;
    return deals > 0 ? Math.max(0, deals - (s.standInGames?.[i] ?? 0)) / deals : 1;
  });
}

/** Gespielte Runden (Gaben) einer Spielrunde, ohne geschmissene. */
export const dealsPlayed = (s: SessionState): number => s.games.filter((g) => g.report.result.scoring !== 'kein-spiel').length;

/**
 * Wertet eine beendete Spielrunde (in Tills Worten: ein Spiel) aus. `keyOf` liefert den Schlüssel eines
 * Teilnehmers (Index in `session.players`), Standard `ratingKey`. Nicht beendet: keine Änderung.
 */
export function rateSession(
  ratings: Readonly<Ratings>,
  session: SessionState,
  keyOf: (player: number) => string = (i) => ratingKey(session.players[i]!),
): { ratings: Ratings; entries: RatingEntry[] } {
  if (!session.finished) return { ratings: { ...ratings }, entries: [] };
  const entries = rateTable(ratings, session.players.map((_, i) => keyOf(i)), session.totals, dealsPlayed(session), ownShares(session));
  return { ratings: applyRating(ratings, entries), entries };
}
