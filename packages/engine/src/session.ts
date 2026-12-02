import { createReport, type GameReport } from './report.js';
import { DEFAULT_TABLE_SETTINGS, type TableSettings } from './settings.js';
import type { GameConfig, GameState, Seat } from './types.js';
import { SEATS } from './types.js';

export interface SessionPlayer {
  name: string;
  /** Computergegner, der bei weniger als 4 Spielern auffüllt. */
  computer: boolean;
}

export interface SessionGame {
  report: GameReport;
  /** Welcher Tischspieler (Index in `players`) auf Spielsitz 0–3 saß. */
  seatPlayers: [number, number, number, number];
}

/**
 * Eine Spielrunde an einem Tisch mit 4–7 Teilnehmern (bei 1–3 Spielern mit Computergegnern aufgefüllt).
 * Eine Runde heißt: jeder Teilnehmer hat einmal gegeben.
 */
export interface SessionState {
  settings: TableSettings;
  players: SessionPlayer[];
  /** Index des aktuellen Gebers in `players`. */
  dealer: number;
  /** Bisherige Gaben, die den Geber weitergeschoben haben. */
  dealsDone: number;
  owesPflichtsolo: boolean[];
  totals: number[];
  games: SessionGame[];
  /**
   * Punkte für fehlende Pflichtsoli, am Ende vergeben: negativ für den Säumigen,
   * positiv (anteilig) für die anderen. Kann Bruchzahlen ergeben.
   */
  penalties: { player: number; points: number; reason: 'pflichtsolo-fehlt' | 'anteil' }[];
  finished: boolean;
}

export interface NextGame {
  config: GameConfig;
  seatPlayers: [number, number, number, number];
}

/** Legt eine Spielrunde an. Bei weniger als 4 Namen werden Computergegner ergänzt. */
export function createSession(
  names: readonly string[],
  settings: TableSettings = DEFAULT_TABLE_SETTINGS,
  options: { firstDealer?: number } = {},
): SessionState {
  if (names.length !== settings.playerCount) throw new Error('Anzahl Namen passt nicht zur Spieleranzahl');
  const players: SessionPlayer[] = names.map((name) => ({ name, computer: false }));
  for (let i = 1; players.length < 4; i++) players.push({ name: `Computer ${i}`, computer: true });
  const owes = settings.rules.pflichtsolo;
  return {
    settings: JSON.parse(JSON.stringify(settings)) as TableSettings,
    players,
    dealer: options.firstDealer ?? 0,
    dealsDone: 0,
    owesPflichtsolo: players.map(() => owes),
    totals: players.map(() => 0),
    games: [],
    penalties: [],
    finished: false,
  };
}

/** Anzahl Gaben der Runde: Runden × Teilnehmer. Pflichtsoli und Schmeißen zählen nicht mit. */
export const totalDeals = (s: SessionState): number => s.settings.rounds * s.players.length;

/** Die 4 Mitspieler links vom Geber. Bei mehr als 4 Teilnehmern setzt der Geber (und ggf. seine Nachbarn rechts) aus. */
function seatPlayersFor(s: SessionState, dealer: number): [number, number, number, number] {
  const n = s.players.length;
  return SEATS.map((i) => (dealer + 1 + i) % n) as [number, number, number, number];
}

function configFor(s: SessionState, dealer: number, forcedPlayer: number | null): NextGame {
  const seatPlayers = seatPlayersFor(s, dealer);
  const forcedSeat = forcedPlayer === null ? -1 : seatPlayers.indexOf(forcedPlayer);
  return {
    seatPlayers,
    config: {
      rules: JSON.parse(JSON.stringify(s.settings.rules)),
      // Spielsitz 3 gilt als Geber, damit Sitz 0 (links vom echten Geber) Vorhand ist.
      dealer: 3,
      owesPflichtsolo: seatPlayers.map((p) => s.owesPflichtsolo[p]!) as GameConfig['owesPflichtsolo'],
      forcedSoloist: forcedSeat >= 0 ? (forcedSeat as Seat) : null,
    },
  };
}

/** Erster Teilnehmer ab `from` (inklusive) im Uhrzeigersinn, der die Bedingung erfüllt. */
function firstFrom(s: SessionState, from: number, pred: (p: number) => boolean): number | null {
  const n = s.players.length;
  for (let i = 0; i < n; i++) if (pred((from + i) % n)) return (from + i) % n;
  return null;
}

/** Einstellungen für das nächste Spiel, oder null, wenn die Runde beendet ist. */
export function nextGame(s: SessionState): NextGame | null {
  if (s.finished) return null;
  const rules = s.settings.rules;
  const n = s.players.length;
  const owing = (p: number) => s.owesPflichtsolo[p] === true;
  const open = s.owesPflichtsolo.filter(Boolean).length;
  const remaining = totalDeals(s) - s.dealsDone;

  if (remaining > 0) {
    let forced: number | null = null;
    if (rules.pflichtsolo && rules.pflichtsoloMode === 'vorfuehrung' && open > 0 && open >= remaining) {
      const active = seatPlayersFor(s, s.dealer);
      forced = active.find(owing) ?? null;
    }
    return configFor(s, s.dealer, forced);
  }
  // Nach der letzten Runde: offene Pflichtsoli reihum anhängen (auch als Rest bei der Vorführung).
  if (rules.pflichtsolo && rules.pflichtsoloMode !== 'strafpunkte' && open > 0) {
    const forced = firstFrom(s, (s.dealer + 1) % n, owing)!;
    return configFor(s, (forced - 1 + n) % n, forced);
  }
  return null;
}

/** Übernimmt ein beendetes Spiel: Punkte, Pflichtsolo-Status, nächster Geber, ggf. Rundenende. */
export function recordGame(s: SessionState, game: GameState, next: NextGame, meta: GameReport['meta'] = {}): SessionState {
  if (game.phase !== 'finished') throw new Error('Das Spiel ist noch nicht beendet');
  const report = createReport(game, { ...meta, gameNumber: s.games.length + 1 });
  const c = report.contract;
  const totals = s.totals.slice();
  next.seatPlayers.forEach((p, seat) => (totals[p]! += report.result.scores[seat]!));
  const owes = s.owesPflichtsolo.slice();
  const pflicht = c.type === 'solo' && c.pflicht;
  if (pflicht) owes[next.seatPlayers[c.soloist]!] = false;

  const regular = s.dealsDone < totalDeals(s);
  // Nach Pflichtsolo oder Schmeißen gibt derselbe Spieler erneut.
  const sameDealer = pflicht || c.type === 'geschmissen';
  let out: SessionState = {
    ...s,
    owesPflichtsolo: owes,
    totals,
    dealer: regular && !sameDealer ? (s.dealer + 1) % s.players.length : s.dealer,
    dealsDone: regular && !sameDealer ? s.dealsDone + 1 : s.dealsDone,
    games: [...s.games, { report, seatPlayers: next.seatPlayers }],
  };
  if (nextGame(out) === null) out = finishSession(out);
  return out;
}

function finishSession(s: SessionState): SessionState {
  const rules = s.settings.rules;
  const penalties: SessionState['penalties'] = [];
  if (rules.pflichtsolo && rules.pflichtsoloMode === 'strafpunkte') {
    // Alle Teilnehmer sind die ganze Spielrunde dabei, also hat jeder alle Runden mitgespielt.
    const roundsPlayed = s.players.map(() => s.settings.rounds);
    s.owesPflichtsolo.forEach((owes, offender) => {
      if (!owes) return;
      const points = rules.pflichtsoloPenaltyPerRound * roundsPlayed[offender]!;
      if (points === 0) return;
      penalties.push({ player: offender, points: -points, reason: 'pflichtsolo-fehlt' });
      const others = s.players.map((_, p) => p).filter((p) => p !== offender);
      const weight = others.reduce((sum, p) => sum + roundsPlayed[p]!, 0);
      for (const p of others) penalties.push({ player: p, points: (points * roundsPlayed[p]!) / weight, reason: 'anteil' });
    });
  }
  const totals = s.totals.slice();
  for (const p of penalties) totals[p.player]! += p.points;
  return { ...s, totals, penalties, finished: true };
}
