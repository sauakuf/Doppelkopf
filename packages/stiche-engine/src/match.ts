import { type GameState, type Rules, createGame, dealOf, maxCards } from './game.js';

/** Wie sich die Kartenzahl von Spiel zu Spiel ändert. */
export type Course = 'hoch' | 'runter' | 'hoch-runter';
export const COURSES: readonly Course[] = ['hoch-runter', 'hoch', 'runter'];

/** Höchste Kartenzahl zur Auswahl; bei vielen Spielern begrenzt durch das Blatt (`topCards`). */
export const TOP_CARDS = [5, 7, 10] as const;
export const topCards = (top: number, players: number): number => Math.min(top, maxCards(players));

/** Kartenzahl je Spiel, z. B. 1, 2, 3, 2, 1. */
export function coursePlan(course: Course, top: number): number[] {
  const up = Array.from({ length: top }, (_, i) => i + 1);
  const down = [...up].reverse();
  return course === 'hoch' ? up : course === 'runter' ? down : [...up, ...down.slice(1)];
}

export interface GameRecord {
  cards: number;
  dealer: number;
  bids: number[];
  won: number[];
  scores: number[];
}

/** Eine Partie: mehrere Spiele nach Plan. `game` ist das laufende oder zuletzt beendete Spiel. */
export interface Match {
  rules: Rules;
  /** Kartenzahl je Spiel. */
  plan: number[];
  history: GameRecord[];
  totals: number[];
  game: GameState;
}

export function newMatch(o: { players: number; rules: Rules; course: Course; top: number; dealer: number; seed: number }): Match {
  const plan = coursePlan(o.course, topCards(o.top, o.players));
  const game = createGame({ players: o.players, cards: plan[0]!, dealer: o.dealer, rules: o.rules, seed: o.seed });
  return { rules: o.rules, plan, history: [], totals: Array<number>(o.players).fill(0), game };
}

/** Alle Spiele gespielt und eingetragen. */
export const matchFinished = (m: Pick<Match, 'plan' | 'history'>): boolean => m.history.length >= m.plan.length;

const dealNext = <M extends Match>(m: M, seed: number): M => ({
  ...m,
  game: createGame({ players: m.totals.length, cards: m.plan[m.history.length]!, dealer: (m.game.dealer + 1) % m.totals.length, rules: m.rules, seed }),
});

/** Beendetes Spiel eintragen und das nächste geben (nach dem letzten bleibt es liegen). */
export function nextGame<M extends Match>(m: M, seed: number): M {
  const g = m.game;
  if (!g.scores || matchFinished(m)) return m;
  const record: GameRecord = { cards: g.cards, dealer: g.dealer, bids: g.bids.map((b) => b!), won: g.won, scores: g.scores };
  const done: M = { ...m, history: [...m.history, record], totals: m.totals.map((t, i) => t + g.scores![i]!) };
  return matchFinished(done) ? done : dealNext(done, seed);
}

/** Kann es nach diesem Spiel eine Revanche geben (Hausregel)? */
export const canRematch = (m: Match): boolean => !!m.rules.rematch && !!m.game.scores && !matchFinished(m);

/**
 * Revanche: Beendetes Spiel eintragen und dieselben Karten noch einmal geben, jeder bekommt das Blatt seines rechten
 * Nachbarn. Sie kommt als zusätzliches Spiel in den Plan, der danach weitergeht wie vorher.
 */
export function rematchGame<M extends Match>(m: M, seed: number): M {
  if (!canRematch(m)) return m;
  const at = m.history.length + 1;
  const { hands, trumpCard } = dealOf(m.game);
  const longer = { ...m, plan: [...m.plan.slice(0, at), m.game.cards, ...m.plan.slice(at)] };
  const next = nextGame(longer, seed);
  return { ...next, game: createGame({ players: hands.length, cards: m.game.cards, dealer: next.game.dealer, rules: m.rules, seed, deal: { hands: hands.map((_, i) => hands[(i + hands.length - 1) % hands.length]!), trumpCard } }) };
}

/** Nach dem Ende noch `games` Spiele: Der Plan läuft von vorn weiter, der Stand bleibt. */
export function extendMatch<M extends Match>(m: M, games: number, seed: number): M {
  if (!matchFinished(m) || !Number.isInteger(games) || games < 1) return m;
  const more = Array.from({ length: games }, (_, i) => m.plan[i % m.plan.length]!);
  return dealNext({ ...m, plan: [...m.plan, ...more] }, seed);
}

/** Platz je Spieler nach Punkten (1 = vorn, bei Gleichstand derselbe Platz). */
export const placesOf = (totals: readonly number[]): number[] => totals.map((t) => 1 + totals.filter((x) => x > t).length);
