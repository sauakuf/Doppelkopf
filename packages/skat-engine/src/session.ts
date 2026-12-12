import { createReport, type GameReport } from './report.js';
import { DEFAULT_RULES, type GameConfig, type GameState, type RuleSet, type Seat } from './types.js';

export interface SkatTableSettings {
  /** Menschen am Tisch, 1–4. Bei weniger als 3 füllen Computer auf, bei 4 setzt der Geber aus. */
  playerCount: number;
  /** Runden; eine Runde = jeder hat einmal gegeben. */
  rounds: number;
  rules: RuleSet;
}

export const DEFAULT_SKAT_TABLE_SETTINGS: SkatTableSettings = { playerCount: 3, rounds: 12, rules: DEFAULT_RULES };

export interface SessionPlayer {
  name: string;
  computer: boolean;
}

export interface SessionGame {
  report: GameReport;
  /** Welcher Tischspieler (Index in `players`) auf Spielsitz 0–2 saß. */
  seatPlayers: [number, number, number];
}

export interface SessionState {
  settings: SkatTableSettings;
  players: SessionPlayer[];
  /** Index des aktuellen Gebers in `players`. */
  dealer: number;
  dealsDone: number;
  totals: number[];
  games: SessionGame[];
  /**
   * Offene Bockrunden als Anzahl verbleibender Spiele je Runde. Nacheinander: nur die erste läuft;
   * gleichzeitig: alle laufen, jede verdoppelt.
   */
  bockRounds: number[];
  /** Verbleibende Spiele einer Ramschrunde. */
  ramschDeals: number;
  finished: boolean;
}

export interface NextGame {
  config: GameConfig;
  seatPlayers: [number, number, number];
}

export function createSession(
  names: readonly string[],
  settings: SkatTableSettings = DEFAULT_SKAT_TABLE_SETTINGS,
  options: { firstDealer?: number } = {},
): SessionState {
  if (names.length !== settings.playerCount) throw new Error('Anzahl Namen passt nicht zur Spieleranzahl');
  if (names.length < 1 || names.length > 4) throw new Error('Skat wird mit 1–4 Menschen gespielt');
  const players: SessionPlayer[] = names.map((name) => ({ name, computer: false }));
  for (let i = 1; players.length < 3; i++) players.push({ name: `Computer ${i}`, computer: true });
  return {
    settings: JSON.parse(JSON.stringify(settings)) as SkatTableSettings,
    players,
    dealer: options.firstDealer ?? 0,
    dealsDone: 0,
    totals: players.map(() => 0),
    games: [],
    bockRounds: [],
    ramschDeals: 0,
    finished: false,
  };
}

export const totalDeals = (s: SessionState): number => s.settings.rounds * s.players.length;

/** Faktor aus laufenden Bockrunden für das nächste Spiel. */
export function bockFactorOf(s: SessionState): number {
  if (s.ramschDeals > 0 || s.bockRounds.length === 0) return 1;
  return s.settings.rules.bockStacking === 'gleichzeitig' ? 2 ** s.bockRounds.length : 2;
}

/** Einstellungen für das nächste Spiel, oder null, wenn die Runde beendet ist. */
export function nextGame(s: SessionState): NextGame | null {
  if (s.finished || s.dealsDone >= totalDeals(s)) return null;
  const n = s.players.length;
  // Die drei Spieler links vom Geber; bei 3 Spielern ist der Geber selbst Sitz 2 (Hinterhand).
  const seatPlayers = [1, 2, 3].map((i) => (s.dealer + i) % n) as [number, number, number];
  return {
    seatPlayers,
    config: {
      rules: JSON.parse(JSON.stringify(s.settings.rules)) as RuleSet,
      dealer: 2 as Seat,
      tableSize: n === 4 ? 4 : 3,
      bockFactor: bockFactorOf(s),
      forceRamsch: s.ramschDeals > 0,
    },
  };
}

/** Übernimmt ein beendetes Spiel: Punkte, Bock- und Ramschrunden, nächster Geber. */
export function recordGame(s: SessionState, game: GameState, next: NextGame, meta: GameReport['meta'] = {}): SessionState {
  if (game.phase !== 'finished' || !game.result) throw new Error('Das Spiel ist noch nicht beendet');
  const report = createReport(game, { ...meta, gameNumber: s.games.length + 1 });
  const rules = s.settings.rules;
  const n = s.players.length;
  const totals = s.totals.slice();
  next.seatPlayers.forEach((p, seat) => (totals[p]! += report.result.scores[seat]!));

  let bockRounds = s.bockRounds.slice();
  let ramschDeals = s.ramschDeals;
  if (game.config.forceRamsch) ramschDeals--;
  else if (bockRounds.length > 0) {
    // Ein Spiel verbraucht je laufender Bockrunde ein Spiel.
    const running = rules.bockStacking === 'gleichzeitig' ? bockRounds.length : 1;
    for (let i = 0; i < running; i++) bockRounds[i]!--;
    const done = bockRounds.filter((r) => r === 0).length;
    bockRounds = bockRounds.filter((r) => r > 0);
    if (rules.ramschAfterBock && rules.ramsch) ramschDeals += done * n;
  }
  if (rules.bock) for (let i = 0; i < report.result.bockEvents.length; i++) bockRounds.push(n);

  const dealsDone = s.dealsDone + 1;
  return {
    ...s,
    totals,
    bockRounds,
    ramschDeals,
    dealer: (s.dealer + 1) % n,
    dealsDone,
    games: [...s.games, { report, seatPlayers: next.seatPlayers }],
    finished: dealsDone >= totalDeals(s),
  };
}
