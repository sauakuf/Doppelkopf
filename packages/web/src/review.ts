import { type AnnouncementReview, type ArmutReview, type CardId, type GameState, type PlayReview, type ReservationReview, type ReviewChoice, type Seat, announcementWorth, cardLabel, parseCardId, reviewAnnouncements, reviewArmutReturn, reviewReservation } from '@doppelkopf/engine';
import { SOLO_LABEL, SUIT_NAME, announcementLabel } from './labels';
import { formatPoints } from './points';

/** Teure Karte mit dem Text, was die andere gebracht hätte (`gainText`). */
export interface CardTip extends PlayReview {
  gain: string;
}

/** Ergebnis von „Was hätte ich besser spielen können?“: teure Karten, die Spielwahl (Solo oder kein Solo), die Rückgabe bei der Armut und die Ansagen. */
export interface GameReview {
  /** Eigene Karten, die klar Spielpunkte gekostet haben (aus der Genauigkeit). */
  plays: CardTip[];
  choice: ReservationReview | null;
  /** null, wenn der Spieler keine Armut mitgenommen hat. */
  armut: ArmutReview | null;
  /** Fehlende und zu mutige Ansagen in der Reihenfolge des Spiels. */
  announcements: AnnouncementReview[];
}

export function gameReview(state: GameState, seat: Seat): Omit<GameReview, 'plays'> {
  return { choice: reviewReservation(state, seat), armut: reviewArmutReturn(state, seat), announcements: reviewAnnouncements(state, seat) };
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

const list = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} und ${words.at(-1)}`);

/** Kartenliste, gleiche Karten zusammengefasst, z. B. „Kreuz König, beide Pik 9 und Karo 9“. */
function cardList(ids: readonly CardId[]): string {
  const labels = ids.map((id) => cardLabel(parseCardId(id)));
  return list([...new Set(labels)].map((l) => (labels.filter((x) => x === l).length > 1 ? `beide ${l}` : l)));
}

/** Hinweis zur Armut-Rückgabe, z. B. „Pik 9 und Herz König zurückgegeben, besser Pik 9 und Pik König, dann bist du Pik frei“. */
export const armutMain = (x: ArmutReview): string =>
  x.best
    ? `${cardList(x.returned)} zurückgegeben, besser ${cardList(x.best)}${x.frees.length ? `, dann bist du ${list(x.frees.map((s) => SUIT_NAME[s]))} frei` : ''}`
    : `${cardList(x.returned)} zurückgegeben, das war in Ordnung`;
export const armutGain = (x: ArmutReview): string => `(im Schnitt etwa ${Math.round(x.loss)} Punkte mehr, Sieg und Sonderpunkte eingerechnet)`;

const percent = (x: number) => `${Math.round(x * 100)} %`;
/** Hinweis zu einer Ansage, z. B. „Re nicht angesagt, der Meister hätte es getan“ oder „„keine 90“ war zu mutig“. */
export const announceMain = (x: AnnouncementReview): string => {
  const said = announcementLabel(x.level, x.party);
  return x.kind === 'missed' ? `${said} nicht angesagt, der Meister hätte es getan` : `„${said}“ war zu mutig`;
};
export const announceGain = (x: AnnouncementReview): string =>
  x.kind === 'missed' ? `(Gewinnchance ${percent(x.chance)})` : `(Gewinnchance damit nur ${percent(x.chance)}, lohnt sich ab etwa ${percent(announcementWorth(x.level))})`;
