import { clone } from '@doppelkopf/core';
import { createReport, type GameReport } from './report.js';
import { type SkatVariant, FORMATS, tablePlaces } from './format.js';
import { DEFAULT_RULES, type GameConfig, type GameState, type RuleSet } from './types.js';

export interface SkatTableSettings {
  /**
   * Menschen am Tisch. Normal 1–4: bei weniger als 3 füllen Computer auf, bei 4 setzt der Geber aus.
   * Skat zu fünft: 1–5, Computer füllen auf 5 auf.
   */
  playerCount: number;
  /** Runden; eine Runde = jeder hat einmal gegeben. */
  rounds: number;
  rules: RuleSet;
  /** Blatt und Spielerzahl (fehlt: normales Skat). */
  variant?: SkatVariant;
}

export const DEFAULT_SKAT_TABLE_SETTINGS: SkatTableSettings = { playerCount: 3, rounds: 12, rules: DEFAULT_RULES };

export interface SessionPlayer {
  name: string;
  computer: boolean;
}

export interface SessionGame {
  report: GameReport;
  /** Welcher Tischspieler (Index in `players`) auf Spielsitz 0, 1, 2 … saß. */
  seatPlayers: number[];
  /** Revanche: gespielt mit den Karten des Spiels davor. */
  rematch?: boolean;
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
  /** Nach dem Ende der Liste weitergespielt: Was bis dahin schon gewertet wurde. */
  booked?: { games: number; totals: number[] };
  /** Nach dem Ende der Liste: Vorschlag, noch so viele Runden zu spielen, und welche Tischspieler dafür sind. */
  more?: { rounds: number; yes: number[] };
}

export interface NextGame {
  config: GameConfig;
  seatPlayers: number[];
  /** Revanche: dieselben Karten wie eben. */
  rematch?: boolean;
}

export function createSession(
  names: readonly string[],
  settings: SkatTableSettings = DEFAULT_SKAT_TABLE_SETTINGS,
  options: { firstDealer?: number } = {},
): SessionState {
  if (names.length !== settings.playerCount) throw new Error('Anzahl Namen passt nicht zur Spieleranzahl');
  const places = tablePlaces(settings.variant ?? 'normal');
  const max = places === 3 ? 4 : places;
  if (names.length < 1 || names.length > max) throw new Error(`Skat wird mit 1–${max} Menschen gespielt`);
  const players: SessionPlayer[] = names.map((name) => ({ name, computer: false }));
  for (let i = 1; players.length < places; i++) players.push({ name: `Computer ${i}`, computer: true });
  return {
    settings: clone(settings),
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
  const variant = s.settings.variant ?? 'normal';
  const active = FORMATS[variant].players;
  // Die aktiven Spieler links vom Geber; spielt der Geber mit, ist er der letzte Sitz (Hinterhand).
  const seatPlayers = Array.from({ length: active }, (_, i) => (s.dealer + i + 1) % n);
  return {
    seatPlayers,
    config: {
      rules: clone(s.settings.rules),
      dealer: active - 1,
      tableSize: n,
      bockFactor: bockFactorOf(s),
      forceRamsch: s.ramschDeals > 0,
      ...(variant === 'normal' ? {} : { variant }),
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
    games: [...s.games, { report, seatPlayers: next.seatPlayers, ...(next.rematch ? { rematch: true } : {}) }],
    finished: dealsDone >= totalDeals(s),
  };
}

/**
 * Zählt die Liste für die Rangliste? Nicht, wenn bei einer Revanche Computer am Tisch saßen: Die Menschen kannten dann
 * alle Karten, die Computer nicht.
 */
export const ratedSession = (s: Pick<SessionState, 'games' | 'players'>): boolean => !(s.games.some((g) => g.rematch) && s.players.some((p) => p.computer));

/** Doch weiterspielen: Eine beendete Liste geht um `rounds` Runden weiter; Stand, Geber und offene Bockrunden bleiben. */
export function extendSession(s: SessionState, rounds: number): SessionState {
  if (!s.finished) throw new Error('Die Liste ist noch nicht beendet');
  if (!Number.isInteger(rounds) || rounds < 1) throw new Error('Ungültige Rundenzahl');
  const { more: _, ...rest } = s;
  return {
    ...rest,
    settings: { ...s.settings, rounds: s.settings.rounds + rounds },
    finished: false,
    booked: { games: s.games.length, totals: s.totals.slice() },
  };
}

/** Der noch nicht gewertete Teil: ohne Weiterspielen die ganze Liste, sonst nur die Spiele seit dem letzten Ende. */
export function unbookedPart(s: SessionState): SessionState {
  if (!s.booked) return s;
  const { booked, ...rest } = s;
  return { ...rest, games: s.games.slice(booked.games), totals: s.totals.map((t, p) => t - booked.totals[p]!) };
}
