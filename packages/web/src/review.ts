import { type GameState, type PlayReview, type ReservationReview, type ReviewChoice, type Seat, reviewPlays, reviewReservation } from '@doppelkopf/engine';
import { SOLO_LABEL } from './labels';
import { formatPoints } from './points';

/** Ergebnis von „Was hätte ich besser spielen können?“: teure Karten und die Spielwahl (Solo oder kein Solo). */
export interface GameReview {
  plays: PlayReview[];
  choice: ReservationReview | null;
}

export function gameReview(state: GameState, seat: Seat): GameReview {
  return { plays: reviewPlays(state, seat, 150), choice: reviewReservation(state, seat) };
}

const choiceLabel = (c: ReviewChoice): string => (c === 'gesund' ? 'Gesund' : c === 'hochzeit' ? 'Hochzeit' : SOLO_LABEL[c]);
const isSolo = (c: ReviewChoice) => c !== 'gesund' && c !== 'hochzeit';

/** Hinweis zur Spielwahl, z. B. „Gesund gemeldet, besser Kreuz-Solo“. */
export const choiceMain = (x: ReservationReview): string =>
  isSolo(x.best)
    ? `${choiceLabel(x.played)} ${isSolo(x.played) ? 'gespielt' : 'gemeldet'}, besser ${choiceLabel(x.best)}`
    : `${choiceLabel(x.played)} gespielt, besser kein Solo${x.best === 'hochzeit' ? ', sondern Hochzeit' : ''}`;

const points = (v: number) => formatPoints(Math.round(v * 10) / 10);
export const choiceGain = (x: ReservationReview): string =>
  `(im Schnitt etwa ${points(x.bestPts)} statt ${points(x.playedPts)} Spielpunkte, Gewinnchance ${Math.round(x.bestWin * 100)} statt ${Math.round(x.playedWin * 100)} %)`;
