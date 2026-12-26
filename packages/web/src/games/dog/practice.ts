/**
 * Tutorial für Dog: zehn kurze Lektionen am normalen Tisch. Jede zeigt eine feste Stellung zu viert mit Partner und
 * stellt eine Aufgabe. Erlaubt ist jeder gültige Zug; passt er nicht zur Aufgabe, erklärt `wrong`, warum, und man
 * versucht es noch einmal. Computer ziehen hier nicht.
 */
import { type Action, type DogState, HOME, applyAction, createGame, isStarter, rankOf, trackLength } from './engine';

const NAMES = ['Du', 'Ingrid', 'Werner', 'Gisela'];
const ME = 0;
/** Länge der Laufbahn und damit das erste Zielfeld. */
const L = trackLength(NAMES.length);
const H = HOME;

export interface Lesson {
  title: string;
  /** Aufgabe mit Erklärung. */
  task: string;
  /** Hervorgehobene Karten. */
  cards: string[];
  /** Figuren je Platz: ich, Ingrid (links), Werner (Partner), Gisela. */
  pawns: number[][];
  hand: string[];
  /** Karten, die die anderen gerade weitergeben; nur in der Lektion dazu. */
  gives?: string[];
  solved: (after: DogState, a: Action) => boolean;
  /** Nach der Lösung; in der letzten Lektion steht stattdessen der Rückblick da. */
  right: string;
  wrong: string;
}

const inGoal = (s: DogState): number => s.pawns[ME]!.filter((p) => p >= L).length;

export const LESSONS: readonly Lesson[] = [
  {
    title: 'Karte weitergeben',
    task: 'Bring deine vier blauen Figuren einmal ums Brett ins Ziel. Werner gegenüber ist dein Partner. Zuerst gebt ihr euch gegenseitig eine Karte. Heraus kommt man nur mit den Karten mit dem Dreieck, 1/11 und 13, oder mit dem Joker. Zwei davon hast du: Gib Werner eine.',
    cards: ['herz-K', 'kreuz-A'],
    pawns: [[H, H, H, H], [H, H, H, H], [H, H, H, H], [H, H, H, H]],
    hand: ['herz-K', 'kreuz-A', 'karo-7', 'pik-5', 'herz-9', 'kreuz-10'],
    gives: ['pik-3', 'karo-4', 'herz-6'],
    solved: (_, a) => a.type === 'give' && (rankOf(a.card) === null || isStarter(rankOf(a.card)!)),
    right: 'Damit kann Werner eine Figur herausbringen, falls er selbst nichts dafür hat. Von ihm hast du eine 4 bekommen.',
    wrong: 'Das ist erlaubt, aber damit kommt Werner nicht heraus. Gib ihm die 1/11 oder die 13, eine der beiden Karten behältst du ja.',
  },
  {
    title: 'Herauskommen',
    task: 'Alle deine Figuren stehen noch im Zwinger, dem großen blauen Kreis. Tippe auf die 13 und dann auf dein Startfeld mit dem Dreieck.',
    cards: ['herz-K'],
    pawns: [[H, H, H, H], [16, H, H, H], [H, H, H, H], [H, H, H, H]],
    hand: ['herz-K', 'pik-5', 'karo-9'],
    solved: (s) => s.pawns[ME]!.includes(0),
    right: 'Auf dem eigenen Startfeld ist deine Figur sicher: Niemand kann sie schlagen, tauschen oder überholen. Auch deine eigenen Figuren kommen nicht an ihr vorbei.',
    wrong: 'Bring mit der 13 eine Figur auf dein Startfeld.',
  },
  {
    title: 'Laufen und schlagen',
    task: 'Die Zahl auf der Karte sagt, wie viele Felder du im Uhrzeigersinn ziehst. Bei 1/11 suchst du es dir aus. Zum Abzählen: Die Bahn knickt alle vier Felder. Acht Felder vor dir steht eine rote Figur von Ingrid. Triff sie genau!',
    cards: ['herz-8'],
    pawns: [[5, H, H, H], [13, H, H, H], [40, H, H, H], [H, H, H, H]],
    hand: ['herz-8', 'kreuz-10', 'karo-D'],
    solved: (s) => s.pawns[1]!.every((p) => p === HOME),
    right: 'Ingrids Figur muss zurück in den Zwinger. Vorsicht: Das gilt auch, wenn du eine eigene Figur oder eine von Werner triffst.',
    wrong: 'So ziehst du an Ingrids Figur vorbei, und überholen allein schadet ihr nicht. Nimm die 8, damit triffst du sie genau.',
  },
  {
    title: 'Wenn nichts geht',
    task: 'Wer ziehen kann, muss ziehen. Du hast aber keine Figur auf der Bahn und keine Karte zum Herauskommen. Dann gibst du alle Karten ab.',
    cards: [],
    pawns: [[H, H, H, H], [23, H, H, H], [35, H, H, H], [48, H, H, H]],
    hand: ['pik-5', 'karo-9', 'kreuz-D'],
    solved: (_, a) => a.type === 'fold',
    right: 'Du setzt jetzt aus, bis neu gegeben wird. Es gibt reihum 6, 5, 4, 3 und 2 Karten, dann wieder 6. Nachgezogen wird nicht.',
    wrong: 'Gib alle Karten ab.',
  },
  {
    title: 'Mit der 4 zurück',
    task: 'Die 4 darf vorwärts oder rückwärts ziehen. Deine Figur steht auf dem Start und hätte eine ganze Runde vor sich. Geh mit ihr 4 Felder zurück!',
    cards: ['karo-4'],
    pawns: [[0, H, H, H], [20, H, H, H], [44, H, H, H], [H, H, H, H]],
    hand: ['karo-4', 'herz-9', 'pik-10'],
    solved: (s) => s.pawns[ME]!.includes(L - 4),
    right: 'Jetzt fehlen nur noch 4 Felder bis zu deinem Start, und dahinter liegt schon das Ziel. Die lange Runde hast du dir gespart.',
    wrong: 'So läufst du die ganze Runde. Wähle bei der 4 das Feld, auf dem −4 steht.',
  },
  {
    title: 'Ins Ziel',
    task: 'Bis zu deinem Start sind es 4 Felder, danach geht es in die vier Zielfelder. Die Zahl muss genau passen, und im Ziel wird niemand übersprungen. Auf dem dritten Zielfeld steht schon eine Figur, die 8 wäre also zu viel. Zieh mit der 6 ins Ziel.',
    cards: ['herz-6'],
    pawns: [[L - 4, L + 2, H, H], [22, H, H, H], [47, H, H, H], [H, H, H, H]],
    hand: ['herz-6', 'kreuz-8', 'karo-D'],
    solved: (s) => inGoal(s) === 2,
    right: 'Im Ziel ist die Figur sicher. Direkt vom Startfeld aus kommt man nicht hinein, erst nach einer ganzen Runde oder nach einer 4 zurück.',
    wrong: 'Deine Figur ist am Ziel vorbeigelaufen und muss noch einmal ganz herum. Nimm die 6 und wähle das Zielfeld.',
  },
  {
    title: 'Figuren tauschen',
    task: 'Die Tauschkarte mit den zwei Pfeilen tauscht eine deiner Figuren mit einer fremden. Ingrids rote Figur steht kurz vor deinem Start, da möchtest du hin. Tippe auf die Tauschkarte und dann auf ihre Figur.',
    cards: ['pik-B'],
    pawns: [[20, H, H, H], [57, H, H, H], [36, H, H, H], [48, H, H, H]],
    hand: ['pik-B', 'herz-3', 'karo-5'],
    solved: (s) => s.pawns[ME]!.includes(57),
    right: 'Du bist 37 Felder weiter, und Ingrid ist genauso weit zurückgefallen. Giselas Figur auf ihrem eigenen Start war geschützt, mit ihr ging kein Tausch.',
    wrong: 'Das ist erlaubt, bringt dich aber nicht so weit nach vorn. Tausche mit Ingrids roter Figur kurz vor deinem Start.',
  },
  {
    title: 'Die 7 aufteilen',
    task: 'Die 7 darfst du auf mehrere Figuren verteilen. Und nur bei der 7 muss jeder heim, den du überholst. Zieh mit der einen Figur 5 Felder ins Ziel und mit der anderen 2 Felder an Ingrids roter Figur vorbei.',
    cards: ['herz-7'],
    pawns: [[L - 3, 8, H, H], [9, 30, H, H], [41, H, H, H], [H, H, H, H]],
    hand: ['herz-7', 'karo-10'],
    solved: (s) => inGoal(s) === 1 && !s.pawns[1]!.includes(9),
    right: 'Mit einer Karte ins Ziel und Ingrid heimgeschickt! Du musst immer alle 7 Felder ziehen. Überholst du eine eigene Figur, muss auch die heim.',
    wrong: 'Hier geht noch mehr: Eine Figur zieht 5 Felder ins Ziel, die andere 2 Felder an Ingrid vorbei.',
  },
  {
    title: 'Der Joker',
    task: 'Der Joker ist jede Karte, die du möchtest. Bis zu deinem Start fehlen 2 Felder, und die ersten beiden Zielfelder sind frei. Spiel ihn als 4 und zieh ins Ziel!',
    cards: ['joker-1'],
    pawns: [[L - 2, L + 2, L + 3, H], [25, 50, H, H], [43, H, H, H], [11, H, H, H]],
    hand: ['joker-1', 'pik-9'],
    solved: (s) => inGoal(s) === 3,
    right: 'Als 3 wäre es auch gegangen. Mit der 4 bleibt das erste Zielfeld für deine letzte Figur frei. Heb dir Joker gut auf, denn sie bringen auch Figuren heraus.',
    wrong: 'Deine Figur ist nicht im Ziel. Spiel den Joker als 4 und wähle das Zielfeld.',
  },
  {
    title: 'Für den Partner ziehen',
    task: 'Deine vier Figuren sind im Ziel. Jetzt ziehst du mit deinen Karten für Werner, denn ihr gewinnt nur zusammen. Seiner letzten grünen Figur fehlen genau 4 Felder.',
    cards: ['karo-4'],
    pawns: [[L, L + 1, L + 2, L + 3], [4, 27, L + 3, H], [29, L + 1, L + 2, L + 3], [55, L + 2, L + 3, H]],
    hand: ['karo-4', 'pik-6'],
    solved: (s) => s.phase === 'finished',
    right: '',
    wrong: 'Werners Figur ist nicht im Ziel. Nimm die 4 und wähle sein freies Zielfeld.',
  },
];

/** Rückblick nach der letzten Lektion. */
export const PRACTICE_END = [
  'Alle acht Figuren sind im Ziel, und du kennst jetzt alle Karten. Nachlesen kannst du sie jederzeit im Zahnrad-Menü unter „Regeln lernen“.',
  'Ohne Partner spielst du mit fünf Figuren, von denen vier ins Ziel müssen. Die Karte gibst du dann nach links weiter, und wenn nichts geht, tauschst du eine Karte gegen eine neue.',
];

/** Die Stellung einer Lektion. `run` zählt die Versuche: So beginnt der Tisch jedes Mal frisch. */
export function lessonState(lesson: Lesson, run = 0): DogState {
  const players = NAMES.map((name, i) => ({ name, computer: i !== ME, level: 'mittel' as const }));
  // Nach dem Weitergeben beginnt Ingrid, sonst bin ich dran.
  const first = lesson.gives ? 1 : ME;
  return {
    ...createGame(players, { teams: true }, run),
    id: `tutorial-${run}`,
    step: run * 10,
    pawns: lesson.pawns.map((p) => [...p]),
    // Solange die anderen Karten haben, wird nach meinem Zug nicht neu gegeben.
    hands: players.map((_, i) => (i === ME ? [...lesson.hand] : ['pik-2', 'herz-5', 'karo-8', 'kreuz-9', 'pik-10'].slice(0, lesson.hand.length - (lesson.gives ? 1 : 0)))),
    phase: lesson.gives ? 'give' : 'play',
    gives: [null, ...(lesson.gives ?? [null, null, null])],
    starter: first,
    turn: first,
    log: [],
  };
}

export interface Attempt {
  s: DogState;
  /** Noch offen, gelöst oder ein Zug, der nicht zur Aufgabe passt. */
  result: 'open' | 'right' | 'wrong';
}
export const startLesson = (lesson: Lesson, run = 0): Attempt => ({ s: lessonState(lesson, run), result: 'open' });
export function tryLesson(lesson: Lesson, at: Attempt, a: Action): Attempt {
  if (at.result !== 'open') return at;
  const s = applyAction(at.s, a);
  return { s, result: lesson.solved(s, a) ? 'right' : 'wrong' };
}
