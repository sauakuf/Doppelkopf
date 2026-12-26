/** Beschriftung der Zahlen im Spielerprofil: je Spiel eine Hauptzahl und einige Zeilen. */
import { fmtRating } from './components/RatingView';
import { decimal, percent, signed } from './format';
import { count, share } from './games/PartyStats';
import { houndCard } from './games/dog/hound-cards';
import type { Tally } from './games/party-stats';
import { parseCard } from './games/romme/melds';
import { GAMES } from './games/skat/skat-prefs';
import type { ProfileGame } from './profile';
import { faceSrc } from './table-info';

export const GAME_NAME = Object.fromEntries(GAMES.map((g) => [g.id, g.name])) as Record<ProfileGame, string>;

interface GameText {
  /** Karte, die für das Spiel steht. */
  card: string;
  /** Hauptzahl: Anteil von `part` an `all`, kurz und ausführlich beschriftet. */
  all: string;
  part: string;
  short: string;
  long: string;
  /** Zeilen nach der Zahl der Spiele; die ersten drei zeigt auch der Spielerpass. */
  rows: (t: Tally) => [label: string, value: string][];
  /** Was die Balken des Verlaufs zeigen: Punkte je Spiel oder Partie, oder nur gewonnen und nicht gewonnen. */
  form: 'spiele' | 'partien' | 'siege';
}

const of = (t: Tally, part: string, all: string) => `${count(t, part)} von ${count(t, all)}`;
const perGame = (t: Tally, f: string) => signed(count(t, f) / count(t, 'spiele'), decimal);

export const GAME_TEXT: Record<ProfileGame, GameText> = {
  doppelkopf: {
    card: 'herz-10-1',
    all: 'entschieden',
    part: 'siege',
    short: 'gewonnen',
    long: 'der Spiele gewonnen',
    rows: (t) => [
      ['Punkte', signed(count(t, 'punkte'))],
      ['Angesagt', percent(count(t, 'ansagen'), count(t, 'bekannt'))],
      ['Soli gewonnen', of(t, 'soliPlus', 'soli')],
      ['Ø Punkte', perGame(t, 'punkte')],
      ['Ansagen falsch', percent(count(t, 'ansagenFalsch'), count(t, 'ansagen'))],
    ],
    form: 'spiele',
  },
  skat: {
    card: 'kreuz-B-1',
    all: 'allein',
    part: 'alleinPlus',
    short: 'allein gewonnen',
    long: 'der Alleinspiele gewonnen',
    rows: (t) => [
      ['Punkte', signed(count(t, 'punkte'))],
      ['Listen Erster', of(t, 'erster', 'listen')],
      ['Alleinspiele', `${count(t, 'allein')} (${percent(count(t, 'allein'), count(t, 'spiele'))})`],
      ['Farbe', share(t, 'farbe', 'farbePlus')],
      ['Grand', share(t, 'grand', 'grandPlus')],
      ['Null', share(t, 'null', 'nullPlus')],
    ],
    form: 'spiele',
  },
  stiche: {
    card: 'pik-A-1',
    all: 'spiele',
    part: 'genau',
    short: 'genau getroffen',
    long: 'der Ansagen genau getroffen',
    rows: (t) => [
      ['Partien Erster', of(t, 'erster', 'partien')],
      ['Ø angesagt', decimal(count(t, 'angesagt') / count(t, 'spiele'))],
      ['Null geschafft', of(t, 'nullGenau', 'null')],
      ['Zu viele Stiche', percent(count(t, 'hoch'), count(t, 'spiele'))],
      ['Zu wenige Stiche', percent(count(t, 'tief'), count(t, 'spiele'))],
    ],
    form: 'partien',
  },
  schafkopf: {
    card: 'kreuz-D-1',
    all: 'spielt',
    part: 'spieltPlus',
    short: 'als Ansager',
    long: 'als Ansager gewonnen',
    rows: (t) => [
      ['Punkte', signed(count(t, 'punkte'))],
      ['Runden Erster', of(t, 'erster', 'runden')],
      ['Angesagt', String(count(t, 'spielt'))],
      ['Rufspiele', share(t, 'ruf', 'rufPlus')],
      ['Wenz', share(t, 'wenz', 'wenzPlus')],
      ['Farbsoli', share(t, 'solo', 'soloPlus')],
    ],
    form: 'partien',
  },
  maumau: {
    card: 'karo-7-1',
    all: 'spiele',
    part: 'siege',
    short: 'gewonnen',
    long: 'der Spiele gewonnen',
    rows: (t) => [
      ['Partien Erster', of(t, 'erster', 'partien')],
      ['Ø Minuspunkte', decimal(count(t, 'minus') / count(t, 'spiele'))],
      ['Mau vergessen', String(count(t, 'vergessen'))],
      ['Teuerstes Spiel', String(count(t, 'maxMinus'))],
    ],
    form: 'siege',
  },
  schwimmen: {
    card: 'herz-A-1',
    all: 'partien',
    part: 'erster',
    short: 'Partien gewonnen',
    long: 'der Partien gewonnen',
    rows: (t) => [
      ['Ø Platz', count(t, 'partien') ? decimal(count(t, 'plaetze') / count(t, 'partien')) : '–'],
      ['Ø Punkte', decimal(count(t, 'punkte') / count(t, 'spiele'))],
      ['31 erreicht', String(count(t, 'einunddreissig'))],
      ['Partien', String(count(t, 'partien'))],
      ['Geklopft', share(t, 'geklopft', 'geklopftPlus')],
    ],
    form: 'siege',
  },
  romme: {
    card: 'herz-D-1',
    all: 'spiele',
    part: 'siege',
    short: 'gewonnen',
    long: 'der Spiele gewonnen',
    rows: (t) => [
      ['Partien Erster', of(t, 'erster', 'partien')],
      ['Ø Minuspunkte', decimal(count(t, 'minus') / count(t, 'spiele'))],
      ['Alles in einem Zug', String(count(t, 'hand'))],
      ['Teuerstes Spiel', String(count(t, 'maxMinus'))],
    ],
    form: 'siege',
  },
  dog: {
    card: 'joker-1',
    all: 'spiele',
    part: 'erster',
    short: 'gewonnen',
    long: 'der Partien gewonnen',
    rows: (t) => [
      ['Geschlagen', String(count(t, 'geschlagen'))],
      ['Heimgeschickt worden', String(count(t, 'heim'))],
      ['Meiste mit einer 7', String(count(t, 'maxSieben'))],
      ['Mit Partner gewonnen', of(t, 'teamPlus', 'team')],
      ['Allein gewonnen', of(t, 'alleinPlus', 'allein')],
    ],
    form: 'siege',
  },
};

/** Bild der Karte, die für ein Spiel steht. Dog hat eigene Karten. */
export const gameCardSrc = (g: ProfileGame): string => (g === 'dog' ? houndCard(parseCard(GAME_TEXT[g].card)) : faceSrc(GAME_TEXT[g].card));

export const mainNumber = (g: ProfileGame, t: Tally): string => percent(count(t, GAME_TEXT[g].part), count(t, GAME_TEXT[g].all));
/** Zum Vergleichen; ohne Grundlage null. */
export const mainRatio = (g: ProfileGame, t: Tally | undefined): number | null => (t && count(t, GAME_TEXT[g].all) ? count(t, GAME_TEXT[g].part) / count(t, GAME_TEXT[g].all) : null);

export function gameRows(g: ProfileGame, t: Tally, rank?: number): [label: string, value: string][] {
  const rows = GAME_TEXT[g].rows(t);
  return rank === undefined ? rows : [...rows.slice(0, 2), ['Rangwert', fmtRating(rank)], ...rows.slice(2)];
}
