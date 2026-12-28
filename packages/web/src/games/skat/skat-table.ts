/**
 * Skat- und Bauernskat-Tisch für das Spiel gegen den Computer: Spielrunde, laufendes Spiel, Speichern.
 * Der Mensch ist immer Tischspieler 0. Gespeichert wird unter eigenen Schlüsseln, getrennt vom Doppelkopf.
 */
import {
  type BauernAction,
  type BauernBotLevel,
  type BauernRules,
  type BauernSeat,
  type BauernState,
  type GameAction,
  type GameState,
  type NextGame,
  type RuleSet,
  type Seat,
  type SessionState,
  type SkatBotLevel,
  type SkatVariant,
  applyAction,
  applyBauernAction,
  bauernBotAction,
  cardId,
  createBauernGame,
  createGame,
  createRng,
  createSession,
  dealBauern,
  dealCards,
  defaultBauernConfig,
  extendSession,
  nextGame,
  recordGame,
  skatBotAction,
  tablePlaces,
  totalDeals,
} from '@doppelkopf/skat-engine';
import { isMoreRounds } from '../../more-rounds';
import { readJson, writeJson } from '../../storage';
import { randomSeed } from '../../table-logic';
import { type RematchWishes, fresh, passLeft } from '../rematch';
import type { Computer } from '../computer-move';
import { newPartyId } from '../party-stats';

const SKAT_TABLE_KEY = 'skat.table.v1';
const BAUERN_TABLE_KEY = 'skat.bauern.v1';

export const BOT_NAMES = ['Lotte', 'Herbert', 'Erna', 'Willi'] as const;

// ---------------------------------------------------------------------------
// Skat zu dritt
// ---------------------------------------------------------------------------

export interface SkatTable extends RematchWishes {
  session: SessionState;
  next: NextGame;
  game: GameState;
  /** Stärke der Computer (Tischspieler 1, 2 …). */
  levels: SkatBotLevel[];
  /**
   * Vorgemerkte Stärken (Tischspieler → Stärke), die erst ab dem nächsten Geben gelten: Ein Computer
   * lässt sich nicht mitten im Spiel schwächer stellen, nachdem er ein schweres Spiel angesagt hat.
   */
  pendingLevels?: Record<number, SkatBotLevel>;
  seed: number;
}

export interface SkatTableOptions {
  rules: RuleSet;
  rounds: number;
  levels: SkatBotLevel[];
  /** Skat zu fünft (fehlt: normal zu dritt). */
  variant?: SkatVariant;
}

/** `rematch`: das beendete Spiel, dessen Karten noch einmal gegeben werden. Die Blätter bleiben auf ihren Sitzen, die Spieler rücken weiter. */
export function startGame(session: SessionState, seed: number, rematch?: GameState): { next: NextGame; game: GameState } {
  const next = nextGame(session)!;
  if (rematch) return { next: { ...next, rematch: true }, game: createGame(next.config, rematch.initialHands, rematch.initialSkat) };
  const { hands, skat } = dealCards(seed, session.settings.variant ?? 'normal');
  return { next, game: createGame(next.config, hands, skat) };
}

export function newSkatTable(o: SkatTableOptions, seed = randomSeed()): SkatTable {
  const variant = o.variant ?? 'normal';
  const places = tablePlaces(variant);
  const settings = { playerCount: 1, rounds: o.rounds, rules: o.rules, ...(variant === 'normal' ? {} : { variant }) };
  const session = createSession(['Du'], settings, { firstDealer: Math.floor(Math.random() * places) });
  for (let i = 1; i < places; i++) session.players[i]!.name = BOT_NAMES[i - 1]!;
  const levels = Array.from({ length: places - 1 }, (_, i) => o.levels[i] ?? o.levels[o.levels.length - 1] ?? 'mittel');
  return { session, ...startGame(session, seed), levels, seed };
}

/** Sitz (0, 1, 2 …) eines Tischspielers im laufenden Spiel (Standard: der Mensch an diesem Gerät, Tischspieler 0). */
export const humanSeat = (t: Pick<SkatTable, 'next'>, me = 0): Seat => t.next.seatPlayers.indexOf(me) as Seat;
/** Tischspieler auf einem Sitz. */
export const playerAt = (t: Pick<SkatTable, 'next'>, seat: number): number => t.next.seatPlayers[seat]!;
export const skatName = (t: Pick<SkatTable, 'next' | 'session'>, seat: number): string => t.session.players[playerAt(t, seat)]!.name;

/** Pause, bevor ein Computer zieht (negativ: niemand muss ziehen). */
export function botDelay(g: GameState): number {
  if (g.phase === 'finished') return -1;
  if (g.phase === 'playing' && g.tricks.length > 0 && (g.currentTrick?.plays.length ?? 0) === 0) return 1300;
  if (g.phase === 'bidding') return 650;
  return 750;
}

export function skatAct(t: SkatTable, a: GameAction): SkatTable {
  return { ...t, game: applyAction(t.game, a) };
}

/** Auftrag an die Computer: der Stand, wer von ihnen (in dieser Reihenfolge) ziehen darf, und der Zufall. */
export interface SkatBotJob {
  game: GameState;
  bots: { seat: Seat; level: SkatBotLevel }[];
  seed: number;
}

export function skatBotJob(t: SkatTable): SkatBotJob | null {
  const g = t.game;
  if (g.phase === 'finished') return null;
  // Computer sind alle Tischspieler mit `computer` (am Online-Tisch auch Vertretungen für Menschen ohne Verbindung).
  const bots = t.next.seatPlayers.map((_, s) => s as Seat).filter((s) => t.session.players[playerAt(t, s)]?.computer);
  // Erst der Spieler am Zug, dann etwaiges Kontra der anderen.
  bots.sort((a, b) => Number(b === g.turn) - Number(a === g.turn));
  return { game: g, bots: bots.map((seat) => ({ seat, level: t.levels[playerAt(t, seat) - 1] ?? 'mittel' })), seed: t.seed + g.actions.length * 7919 };
}

export function runSkatBotJob(job: SkatBotJob): GameAction | null {
  const rng = createRng(job.seed);
  for (const { seat, level } of job.bots) {
    const a = skatBotAction(job.game, seat, level, rng);
    if (a) return a;
  }
  return null;
}

/** Nächster Zug eines Computers, falls einer dran ist (auch Kontra/Re außer der Reihe). */
export function skatBotMove(t: SkatTable): GameAction | null {
  const job = skatBotJob(t);
  return job && runSkatBotJob(job);
}

/** Rechnet ein Computer der stärksten Stufen mit? Dann gehört der Zug in den Hintergrund. */
export const isSlowJob = (job: SkatBotJob): boolean => job.bots.some((b) => b.level === 'profi' || b.level === 'gott');

/** Ein Mensch ist mit seiner letzten Karte am Zug: der einzig mögliche Zug. Sonst null. */
export function skatLastCard(t: SkatTable): GameAction | null {
  const g = t.game;
  if (g.phase !== 'playing' || g.turn === null || t.session.players[playerAt(t, g.turn)]?.computer) return null;
  const hand = g.hands[g.turn]!;
  return hand.length === 1 ? { type: 'play', seat: g.turn, card: cardId(hand[0]!) } : null;
}

/** Kann es nach diesem Spiel eine Revanche mit denselben Karten geben (Hausregel)? */
export const skatCanRematch = (t: SkatTable): boolean =>
  !!t.session.settings.rules.rematch && t.game.phase === 'finished' && t.game.result!.type !== 'eingepasst' && !t.session.finished && t.session.dealsDone + 1 < totalDeals(t.session);

/** Beendetes Spiel in die Liste übernehmen und das nächste geben (`rematch`: mit denselben Karten). */
export function skatNextGame(t: SkatTable, rematch = false): SkatTable {
  const again = rematch && skatCanRematch(t) ? t.game : undefined;
  const session = recordGame(t.session, t.game, t.next);
  const { pendingLevels, ...rest } = fresh(t);
  const levels = t.levels.map((l, i) => pendingLevels?.[i + 1] ?? l);
  if (session.finished) return { ...rest, session, levels };
  const seed = randomSeed();
  return { ...rest, session, levels, seed, ...startGame(session, seed, again) };
}

/** Nach dem Ende der Liste doch weiterspielen: noch `rounds` Runden, gleich das nächste Spiel geben. */
export function skatPlayOn<T extends SkatTable>(t: T, rounds: number): T {
  if (!t.session.finished || !isMoreRounds(rounds)) return t;
  const session = extendSession(t.session, rounds);
  const seed = randomSeed();
  return { ...t, session, seed, ...startGame(session, seed) };
}

/** Stärke eines Computers (Tischspieler `player`, ab 1) für das nächste Geben vormerken; gleiche Stärke wie jetzt nimmt sie zurück. */
export function queueSkatLevel(t: SkatTable, player: number, level: SkatBotLevel): SkatTable {
  if (player < 1 || player > t.levels.length) return t;
  const pendingLevels = { ...t.pendingLevels };
  if (t.levels[player - 1] === level) delete pendingLevels[player];
  else pendingLevels[player] = level;
  const { pendingLevels: _, ...rest } = t;
  return Object.keys(pendingLevels).length ? { ...rest, pendingLevels } : rest;
}

export const saveSkatTable = (t: SkatTable | null): void => writeJson(SKAT_TABLE_KEY, t);

export function loadSkatTable(): SkatTable | null {
  const t = readJson<SkatTable>(SKAT_TABLE_KEY);
  return t?.session && t.game && t.next ? t : null;
}

// ---------------------------------------------------------------------------
// Bauernskat zu zweit
// ---------------------------------------------------------------------------

export interface BauernTable extends RematchWishes {
  /** Kennzeichen der Partie (fehlt bei Tischen aus älteren Versionen). */
  id?: string;
  rules: BauernRules;
  level: BauernBotLevel;
  /** Vorgemerkte Stärke des Computers, gilt ab dem nächsten Geben. */
  pendingLevel?: BauernBotLevel;
  /** Spiele je Partie (0 = ohne Ende). */
  games: number;
  /** Punkte von dir (0) und dem Computer (1). */
  totals: [number, number];
  history: { kind: BauernState['kind']; declarer: BauernSeat | null; won: boolean; scores: [number, number] }[];
  game: BauernState;
  seed: number;
}

export const BAUERN_BOT_NAME = 'Herbert';

export function newBauernTable(rules: BauernRules, level: BauernBotLevel, games: number, seed = randomSeed()): BauernTable {
  const dealer = (seed % 2) as BauernSeat;
  return { id: newPartyId(), rules, level, games, totals: [0, 0], history: [], seed, game: createBauernGame(defaultBauernConfig(dealer, rules), dealBauern(seed)) };
}

export const bauernFinished = (t: BauernTable) => t.games > 0 && t.history.length >= t.games;

export function bauernAct(t: BauernTable, a: BauernAction): BauernTable {
  return { ...t, game: applyBauernAction(t.game, a) };
}

export function bauernBotMove(t: BauernTable): BauernAction | null {
  if (t.game.phase === 'finished') return null;
  return bauernBotAction(t.game, 1, t.level, createRng(t.seed + t.game.actions.length * 7919));
}

export const BAUERN_COMPUTER: Computer<BauernTable, BauernAction> = {
  game: 'bauernskat',
  move: bauernBotMove,
  slow: (t) => t.level === 'profi' && t.game.phase !== 'finished',
};

/** Pause, bevor ein Computer zieht (negativ: niemand muss ziehen). */
export function bauernDelay(g: BauernState): number {
  if (g.phase === 'finished') return -1;
  if (g.phase === 'playing' && g.tricks.length > 0 && (g.currentTrick?.plays.length ?? 0) === 0) return 1300;
  return 750;
}

/** Der Mensch auf Sitz `seat` ist mit seiner letzten Karte am Zug: der einzig mögliche Zug. Sonst null. */
export function bauernLastCard(t: BauernTable, seat: BauernSeat = 0): BauernAction | null {
  const g = t.game;
  if (g.phase !== 'playing' || g.turn !== seat) return null;
  const left = g.stacks[seat]!.flatMap((st) => [st.top, st.bottom]).filter((c) => c !== null);
  return left.length === 1 ? { type: 'play', seat, card: cardId(left[0]!) } : null;
}

/** Kann es nach diesem Spiel eine Revanche mit vertauschten Seiten geben (Hausregel)? */
export const bauernCanRematch = (t: BauernTable): boolean =>
  !!t.rules.rematch && t.game.phase === 'finished' && t.game.result!.type !== 'eingepasst' && !bauernFinished(t) && (t.games === 0 || t.history.length + 1 < t.games);

export function bauernNextGame(t: BauernTable, rematch = false): BauernTable {
  const again = rematch && bauernCanRematch(t);
  const r = t.game.result!;
  const history = [...t.history, { kind: t.game.kind, declarer: t.game.declarer, won: r.won, scores: r.scores }];
  const totals: [number, number] = [t.totals[0] + r.scores[0], t.totals[1] + r.scores[1]];
  const { pendingLevel, ...rest } = fresh(t);
  const done = { ...rest, history, totals, level: pendingLevel ?? t.level };
  return bauernFinished(done) ? done : bauernDeal(done, again);
}

/** Das nächste Spiel geben; der andere ist Geber. `rematch`: dieselben Karten, jeder mit der Auslage des anderen. */
function bauernDeal(t: BauernTable, rematch = false): BauernTable {
  const seed = randomSeed();
  const { hidden, open } = t.game.initialDeal;
  const dealer = (t.game.config.dealer === 0 ? 1 : 0) as BauernSeat;
  return { ...t, ...(rematch ? { again: true } : {}), seed, game: createBauernGame(defaultBauernConfig(dealer, t.rules), rematch ? { hidden: passLeft(hidden), open: passLeft(open) } : dealBauern(seed)) };
}

/** Auswahl der Spiele je Partie (0 = ohne Ende). */
export const BAUERN_GAMES = [6, 10, 20, 0] as const;

/** Auswahl beim Weiterspielen nach dem Ende der Partie (Anzahl weiterer Spiele). */
export const BAUERN_MORE_GAMES = [2, 6, 10, 20] as const;

/** Nach dem Ende der Partie doch weiterspielen: noch `games` Spiele, der Stand läuft weiter. */
export function bauernPlayOn(t: BauernTable, games: number): BauernTable {
  if (!bauernFinished(t) || !(BAUERN_MORE_GAMES as readonly number[]).includes(games)) return t;
  return bauernDeal({ ...t, games: t.history.length + games });
}

/** Stärke des Computers für das nächste Geben vormerken; gleiche Stärke wie jetzt nimmt sie zurück. */
export function queueBauernLevel(t: BauernTable, level: BauernBotLevel): BauernTable {
  const { pendingLevel: _, ...rest } = t;
  return level === t.level ? rest : { ...rest, pendingLevel: level };
}

export const saveBauernTable = (t: BauernTable | null): void => writeJson(BAUERN_TABLE_KEY, t);

export function loadBauernTable(): BauernTable | null {
  const t = readJson<BauernTable>(BAUERN_TABLE_KEY);
  return t?.game && t.totals ? t : null;
}
