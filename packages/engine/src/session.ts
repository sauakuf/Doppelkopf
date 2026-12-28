import { clone } from '@doppelkopf/core';
import { createReport, type GameReport } from './report.js';
import { DEFAULT_TABLE_SETTINGS, PLAYER_COUNT_RANGE, type TableSettings } from './settings.js';
import type { BotLevel, BotStyle, GameConfig, GameState, Seat } from './types.js';
import { SEATS } from './types.js';

export interface SessionPlayer {
  name: string;
  /** Computergegner, der freie Plätze auffüllt (mindestens 4 am Tisch, auf Wunsch bis 7). */
  computer: boolean;
  /** Spielstärke des Computergegners (fehlt bei Menschen; alte Spielstände: leicht). */
  level?: BotLevel;
  /** Stil des Computergegners: gleiche Stärke, aber mutiger oder vorsichtiger beim Ansagen. */
  style?: BotStyle;
}

export interface SessionGame {
  report: GameReport;
  /** Welcher Tischspieler (Index in `players`) auf Spielsitz 0–3 saß. */
  seatPlayers: [number, number, number, number];
  /** Revanche: dieselben Karten wie im Spiel davor, jeder mit dem Blatt eines anderen. */
  rematch?: boolean;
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
  /** Bisherige gezählte Spiele der Runde (auch Pflichtsoli, aber kein Schmeißen und keine angehängten Soli). */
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
  /** Wer vorzeitig aufhören möchte (je Teilnehmer). Fehlt in Spielständen älterer Versionen. */
  quitRequested?: boolean[];
  /** Nach so vielen Gaben endet die Runde vorzeitig (nach einer Abstimmung), sonst null. */
  endAfterDeals?: number | null;
  /** true, wenn die Runde vorzeitig endet. Nach dem Ende nur noch, wenn dadurch wirklich etwas ausgefallen ist. */
  endedEarly?: boolean;
  /** Hausregel Bock: so viele Spiele zählen noch doppelt. */
  bockLeft?: number;
  /** Nachgespieltes, geteiltes Spiel: zählt nicht in Archiv und Statistik. */
  replay?: boolean;
  /** Online: Im laufenden Spiel hat (zeitweise) ein Computer für diesen Teilnehmer gespielt. */
  standIn?: boolean[];
  /** Online: so viele gewertete Spiele hat ein Computer (zumindest zeitweise) für den Teilnehmer gespielt. */
  standInGames?: number[];
  /** Online: wurde in dieser Runde einmal vom Computer vertreten (kein Strafpunkt für ein fehlendes Pflichtsolo). */
  excused?: boolean[];
  /**
   * Online: Ein Mensch ist nach so vielen Spielen dazugekommen. Er hat den Platz eines Computers übernommen (`stood`: davon
   * als vertreten gezählt) oder einen zusätzlichen bekommen (`missed`: in so vielen Runden gibt er nicht).
   */
  joined?: ({ games: number; stood: number; missed?: number } | null)[];
  /** Nach dem Rundenende weitergespielt: Was bis dahin schon gewertet wurde (Archiv, Statistik, Rangliste). */
  booked?: { games: number; totals: number[]; penalties: number; standInGames?: number[] };
  /** Nach dem Rundenende: Vorschlag, noch so viele Runden zu spielen, und welche Teilnehmer dafür sind. */
  more?: { rounds: number; yes: number[] };
  /** Hausregel Revanche: welche Teilnehmer nach dem beendeten Spiel dieselben Karten noch einmal wollen. */
  rematch?: number[];
}

/** Spielt gerade ein Computer vertretungsweise für diesen (menschlichen) Teilnehmer? */
export const isStandingIn = (s: SessionState, p: number): boolean => !!s.excused?.[p] && !!s.players[p]?.computer;

/**
 * Online: Ein Computer übernimmt den Platz eines Teilnehmers ohne Verbindung (on) oder gibt ihn zurück.
 * Das laufende Spiel zählt dann als vertreten; ein fehlendes Pflichtsolo kostet den Teilnehmer nichts mehr.
 */
export function setStandIn(s: SessionState, p: number, on: boolean): SessionState {
  const players = s.players.map((q, i) => (i === p ? { ...q, computer: on, level: on ? ('mittel' as const) : undefined } : q));
  if (!on) return { ...s, players };
  const flag = (a: boolean[] | undefined) => s.players.map((_, i) => i === p || (a?.[i] ?? false));
  return { ...s, players, standIn: flag(s.standIn), excused: flag(s.excused) };
}

/**
 * Online: Ein Mensch übernimmt den Platz eines Computers samt Punktestand. Die Spiele, die der Computer bis dahin
 * gespielt hat (mit `current` auch das laufende), zählen als vertreten, und ein fehlendes Pflichtsolo kostet nichts.
 */
export function takeOverPlayer(s: SessionState, p: number, name: string, current: boolean): SessionState {
  const stoodIn = (games: readonly SessionGame[]) => games.filter((g) => g.seatPlayers.includes(p) && g.report.result.scoring !== 'kein-spiel').length;
  const put = <T>(list: readonly T[] | undefined, or: T, value: T): T[] => s.players.map((_, i) => (i === p ? value : (list?.[i] ?? or)));
  const stood = stoodIn(s.games);
  return {
    ...s,
    players: s.players.map((q, i) => (i === p ? { name, computer: false } : q)),
    standIn: put(s.standIn, false, current),
    standInGames: put(s.standInGames, 0, stood),
    excused: put(s.excused, false, true),
    joined: put(s.joined, null, { games: s.games.length, stood }),
    ...(s.booked ? { booked: { ...s.booked, standInGames: put(s.booked.standInGames, 0, stoodIn(s.games.slice(0, s.booked.games))) } } : {}),
  };
}

/**
 * Online: Am laufenden Tisch kommt ein Mensch auf einem zusätzlichen Platz dazu, zwischen dem letzten und dem ersten
 * Teilnehmer. Er beginnt bei 0 Punkten, schuldet kein Pflichtsolo und gibt in jeder Runde, in der diese Stelle noch
 * nicht an der Reihe war. Nur zwischen zwei Spielen.
 */
export function addPlayer(s: SessionState, name: string): SessionState {
  const n = s.players.length;
  if (n >= PLAYER_COUNT_RANGE.max) throw new Error('Der Tisch ist voll');
  const inRound = roundSlots(s) % n;
  const missed = Math.floor(roundSlots(s) / n) + (s.dealer < inRound ? 1 : 0);
  const add = <T>(list: readonly T[] | undefined, or: T, value: T): T[] => [...s.players.map((_, i) => list?.[i] ?? or), value];
  return {
    ...s,
    settings: { ...s.settings, playerCount: Math.min(PLAYER_COUNT_RANGE.max, s.settings.playerCount + 1) },
    players: [...s.players, { name, computer: false }],
    owesPflichtsolo: [...s.owesPflichtsolo, false],
    totals: [...s.totals, 0],
    joined: add(s.joined, null, { games: s.games.length, stood: 0, missed }),
    ...(s.quitRequested ? { quitRequested: [...s.quitRequested, false] } : {}),
    ...(s.standIn ? { standIn: add(s.standIn, false, false) } : {}),
    ...(s.standInGames ? { standInGames: add(s.standInGames, 0, 0) } : {}),
    ...(s.excused ? { excused: add(s.excused, false, false) } : {}),
    ...(s.booked ? { booked: { ...s.booked, totals: [...s.booked.totals, 0], ...(s.booked.standInGames ? { standInGames: add(s.booked.standInGames, 0, 0) } : {}) } } : {}),
  };
}

/** Gaben, die wegen später Dazugekommener ausfallen. */
const missedDeals = (s: SessionState): number => (s.joined ?? []).reduce((sum, j) => sum + (j?.missed ?? 0), 0);

/** Wie weit die Runden sind, in Gaben: Was ein später Dazugekommener verpasst hat, gilt als erledigt. */
const roundSlots = (s: SessionState): number => s.dealsDone + missedDeals(s);

/** Angefangene Runden bis jetzt. */
export const roundsBegun = (s: SessionState): number => Math.ceil(roundSlots(s) / s.players.length);

/** So viele Spiele fehlen, bis die Runde voll ist (`gameOpen`: das laufende Spiel zählt schon als gespielt). */
export function dealsToFullRound(s: SessionState, gameOpen = false): number {
  const slots = roundSlots(s) + (gameOpen ? 1 : 0);
  return Math.ceil(slots / s.players.length) * s.players.length - slots;
}

/** Wie die Runde nach einem Aufhören-Wunsch enden soll. */
export type QuitChoice = 'sofort' | 'volle-runden';

export interface NextGame {
  config: GameConfig;
  seatPlayers: [number, number, number, number];
  /** Revanche mit den Karten des vorigen Spiels. */
  rematch?: boolean;
}

/**
 * Legt eine Spielrunde an. Freie Plätze bis `seats` (Standard und Minimum 4, höchstens 7) bekommen Computergegner
 * (Namen aus `botNames`, sonst „Computer n“). Ab 5 am Tisch setzt reihum jemand aus.
 */
export function createSession(
  names: readonly string[],
  settings: TableSettings = DEFAULT_TABLE_SETTINGS,
  options: { seats?: number; firstDealer?: number; levels?: readonly BotLevel[]; styles?: readonly BotStyle[]; botNames?: readonly string[] } = {},
): SessionState {
  if (names.length !== settings.playerCount) throw new Error('Anzahl Namen passt nicht zur Spieleranzahl');
  const players: SessionPlayer[] = names.map((name) => ({ name, computer: false }));
  const seats = tableSize(names.length, options.seats);
  for (let i = 1; players.length < seats; i++) players.push({ name: options.botNames?.[i - 1] ?? `Computer ${i}`, computer: true, level: options.levels?.[i - 1] ?? 'mittel', ...(options.styles?.[i - 1] && options.styles[i - 1] !== 'normal' ? { style: options.styles[i - 1] } : {}) });
  const owes = settings.rules.pflichtsolo;
  return {
    settings: clone(settings),
    players,
    dealer: options.firstDealer ?? 0,
    dealsDone: 0,
    owesPflichtsolo: players.map(() => owes),
    totals: players.map(() => 0),
    games: [],
    penalties: [],
    finished: false,
    quitRequested: players.map(() => false),
    endAfterDeals: null,
    endedEarly: false,
  };
}

/** Teilnehmer am Tisch: mindestens 4 und alle Menschen, auf Wunsch (`seats`) mit Computern bis 7 aufgefüllt. */
export const tableSize = (humans: number, seats = 4): number => Math.max(4, humans, Math.min(PLAYER_COUNT_RANGE.max, Math.floor(seats) || 4));

/** Teilnehmer, die in diesem Spiel aussetzen: der Geber zuerst, dann seine Nachbarn rechts. Leer bei 4 am Tisch. */
export function sittingOut(playerCount: number, seatPlayers: readonly number[]): number[] {
  const dealer = dealerOf(playerCount, seatPlayers);
  return Array.from({ length: playerCount }, (_, i) => (dealer - i + playerCount) % playerCount).filter((p) => !seatPlayers.includes(p));
}

/** Wer in diesem Spiel gibt: rechts von Spielsitz 0. Ab 5 am Tisch spielt er selbst nicht mit. */
export const dealerOf = (playerCount: number, seatPlayers: readonly number[]): number => (seatPlayers[0]! - 1 + playerCount) % playerCount;

/** Anzahl Gaben der Runde: Runden × Teilnehmer, ohne verpasste Gaben später Dazugekommener. Pflichtsoli zählen mit, Schmeißen und angehängte Pflichtsoli nicht. */
export const totalDeals = (s: SessionState): number => s.settings.rounds * s.players.length - missedDeals(s);

/**
 * So viele Gaben werden wirklich gespielt: weniger als `totalDeals`, wenn die Runde vorzeitig endet. Das laufende Spiel
 * zählt mit, denn auch bei „sofort“ wird es noch zu Ende gespielt.
 */
export const dealsToPlay = (s: SessionState): number =>
  s.endAfterDeals == null ? totalDeals(s) : Math.min(totalDeals(s), Math.max(s.endAfterDeals, s.dealsDone + 1));

/** Die 4 Mitspieler links vom Geber. Bei mehr als 4 Teilnehmern setzt der Geber (und ggf. seine Nachbarn rechts) aus. */
function seatPlayersFor(s: SessionState, dealer: number): [number, number, number, number] {
  const n = s.players.length;
  return SEATS.map((i) => (dealer + 1 + i) % n) as [number, number, number, number];
}

function configFor(s: SessionState, dealer: number, forcedPlayer: number | null): NextGame {
  const seatPlayers = seatPlayersFor(s, dealer);
  // Ab 5 Teilnehmern spielt jeder nur 4 von n Spielen mit: Für die Computer zählt, wie viele davon ihnen noch bleiben.
  const own = (deals: number) => Math.floor((deals * 4) / s.players.length);
  const forcedSeat = forcedPlayer === null ? -1 : seatPlayers.indexOf(forcedPlayer);
  return {
    seatPlayers,
    config: {
      rules: clone(s.settings.rules),
      // Spielsitz 3 gilt als Geber, damit Sitz 0 (links vom echten Geber) Vorhand ist.
      dealer: 3,
      // Wer gerade vom Computer vertreten wird, schuldet in diesem Spiel kein Pflichtsolo (der Computer spielt es nicht für ihn).
      owesPflichtsolo: seatPlayers.map((p) => s.owesPflichtsolo[p]! && !isStandingIn(s, p)) as GameConfig['owesPflichtsolo'],
      forcedSoloist: forcedSeat >= 0 ? (forcedSeat as Seat) : null,
      dealsLeft: own(Math.max(0, totalDeals(s) - s.dealsDone - 1)),
      totalDeals: own(totalDeals(s)),
      ...(s.settings.rules.bock && (s.bockLeft ?? 0) > 0 ? { bock: true } : {}),
      ...(s.players.some((p) => p.level === 'gott') ? { seesCards: seatPlayers.map((p) => s.players[p]!.level === 'gott') as GameConfig['seesCards'] } : {}),
      ...(s.players.some((p) => p.style) ? { botStyles: seatPlayers.map((p) => s.players[p]!.style ?? 'normal') as GameConfig['botStyles'] } : {}),
    },
  };
}

/** Erster Teilnehmer ab `from` (inklusive) im Uhrzeigersinn, der die Bedingung erfüllt. */
function firstFrom(s: SessionState, from: number, pred: (p: number) => boolean): number | null {
  const n = s.players.length;
  for (let i = 0; i < n; i++) if (pred((from + i) % n)) return (from + i) % n;
  return null;
}

/**
 * Blätter für die Revanche: Jeder bekommt das Blatt, das eben der Spieler rechts von ihm hatte. Meist ist der Geber
 * eins weitergerückt, dann bleiben die Blätter auf ihren Spielsitzen und die Vorhand hat wieder das Vorhand-Blatt.
 * Gibt derselbe noch einmal (nach einem Pflichtsolo), wandern die Blätter.
 */
export function rematchHands<T>(hands: readonly T[], before: readonly number[], now: readonly number[]): T[] {
  return before.every((p, i) => p === now[i]) ? hands.map((_, i) => hands[(i + 3) % 4]!) : [...hands];
}

/**
 * Zählt die Runde für die Rangliste? Nicht, wenn bei einer Revanche Computer am Tisch saßen: Die Menschen kannten
 * dann alle Karten, die Computer nicht.
 */
export const ratedSession = (s: SessionState): boolean => !(s.games.some((g) => g.rematch) && s.players.some((p, i) => p.computer && !s.excused?.[i]));

/** Einstellungen für das nächste Spiel, oder null, wenn die Runde beendet ist. */
export function nextGame(s: SessionState): NextGame | null {
  if (s.finished) return null;
  const rules = s.settings.rules;
  const n = s.players.length;
  const owing = (p: number) => s.owesPflichtsolo[p] === true && !isStandingIn(s, p);
  const open = s.players.filter((_, p) => owing(p)).length;
  const remaining = totalDeals(s) - s.dealsDone;

  if (s.endAfterDeals != null && s.dealsDone >= s.endAfterDeals) return null;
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
  // Nach Schmeißen und nach einem Pflichtsolo gibt derselbe Spieler noch einmal. Geschmissen zählt nicht,
  // ein Pflichtsolo zählt als Spiel der Runde.
  const counts = regular && c.type !== 'geschmissen';
  // Bock: ein gespieltes Bockspiel verbraucht eins; verlorenes Solo, 120:120 oder Re und Kontra
  // im selben Spiel bringen eine Runde Bockspiele (je Spieler eins) dazu.
  let bockLeft = s.bockLeft ?? 0;
  if (game.config.bock && c.type !== 'geschmissen' && bockLeft > 0) bockLeft--;
  if (s.settings.rules.bock && c.type !== 'geschmissen' && !report.result.aborted) {
    const r = report.result;
    const soloLost = c.type === 'solo' && r.winner !== r.parties[c.soloist];
    const tie = r.eyes.re === 120;
    const both = new Set(game.announcements.map((a) => a.party)).size === 2;
    if (soloLost || tie || both) bockLeft += s.players.length;
  }
  // Vertretung mitzählen; im nächsten Spiel gilt als vertreten, wer weiter vom Computer gespielt wird.
  const standInGames = s.standIn ? s.players.map((_, i) => (s.standInGames?.[i] ?? 0) + (s.standIn![i] && next.seatPlayers.includes(i) && report.result.scoring !== 'kein-spiel' ? 1 : 0)) : s.standInGames;
  const standIn = s.excused ? s.players.map((_, i) => isStandingIn(s, i)) : s.standIn;
  let out: SessionState = {
    ...s,
    ...(standIn ? { standIn } : {}),
    ...(standInGames ? { standInGames } : {}),
    bockLeft,
    owesPflichtsolo: owes,
    totals,
    dealer: counts && !pflicht ? (s.dealer + 1) % s.players.length : s.dealer,
    dealsDone: counts ? s.dealsDone + 1 : s.dealsDone,
    games: [...s.games, { report, seatPlayers: next.seatPlayers, ...(next.rematch ? { rematch: true } : {}) }],
  };
  if (nextGame(out) === null) out = finishSession(out);
  return out;
}

/** Ein Teilnehmer meldet (oder widerruft), dass er vorzeitig aufhören möchte. */
export function setQuitRequest(s: SessionState, player: number, wanted: boolean): SessionState {
  const quitRequested = s.players.map((_, i) => s.quitRequested?.[i] ?? false);
  quitRequested[player] = wanted;
  return { ...s, quitRequested };
}

/** Vor dem nächsten Geben abstimmen? Ja, wenn mindestens einer aufhören möchte und noch nichts entschieden ist. */
export function quitVoteDue(s: SessionState): boolean {
  return !s.finished && s.endAfterDeals == null && (s.quitRequested ?? []).some(Boolean);
}

/**
 * Wertet die Abstimmung aus: Mehrheit entscheidet, bei Gleichstand wird bis zum Ende der
 * laufenden Runde gespielt (Spielzahl durch Teilnehmer teilbar). Liefert die Spielrunde, die
 * entweder sofort beendet ist oder nach der passenden Zahl Gaben endet.
 */
export function resolveQuitVote(s: SessionState, votes: readonly QuitChoice[]): SessionState {
  return endEarly(s, quitVoteOutcome(votes), false);
}

/** Wie viele Teilnehmer Menschen sind. Computer stimmen beim Aufhören nicht mit. */
export const humanCount = (s: SessionState): number => s.players.filter((p) => !p.computer).length;

/**
 * Legt das vorzeitige Ende fest, ohne Abstimmung: wenn nur ein Mensch am Tisch sitzt,
 * entscheidet er allein. `gameOpen`: Das laufende (oder gerade beendete, noch nicht
 * verbuchte) Spiel wird noch zu Ende gespielt und gezählt.
 */
export function endEarly(s: SessionState, choice: QuitChoice, gameOpen: boolean): SessionState {
  const endAfterDeals = choice === 'sofort' ? s.dealsDone : s.dealsDone + (gameOpen ? 1 : 0) + dealsToFullRound(s, gameOpen);
  let out: SessionState = { ...s, endAfterDeals, quitRequested: s.players.map(() => false), endedEarly: true };
  if (!gameOpen && nextGame(out) === null) out = finishSession(out);
  return out;
}

/** Ergebnis einer Abstimmung, ohne sie anzuwenden (für die Anzeige). */
export function quitVoteOutcome(votes: readonly QuitChoice[]): QuitChoice {
  const sofort = votes.filter((v) => v === 'sofort').length;
  return sofort > votes.length - sofort ? 'sofort' : 'volle-runden';
}

/**
 * Rundet einen Punktestand auf Hundertstel und entfernt Gleitkommareste: Pflichtsolo-Anteile (z. B. ein Drittel)
 * ergeben in der Summe sonst Werte wie 2.9999999999999996. „+ 0“ macht aus -0 eine 0.
 */
export const roundPoints = (n: number): number => Math.round(n * 100) / 100 + 0;

/**
 * Doch weiterspielen: Eine beendete Runde geht um `rounds` Runden weiter, der Punktestand läuft durch.
 * Eine angebrochene Runde (vorzeitiges Ende) wird vorher noch voll gespielt. Wer für ein fehlendes
 * Pflichtsolo schon Strafpunkte bekommen hat, schuldet keins mehr.
 */
export function extendSession(s: SessionState, rounds: number): SessionState {
  if (!s.finished) throw new Error('Die Runde ist noch nicht beendet');
  if (!Number.isInteger(rounds) || rounds < 1) throw new Error('Ungültige Rundenzahl');
  const { more: _, ...rest } = s;
  const paid = new Set(s.penalties.filter((p) => p.reason === 'pflichtsolo-fehlt').map((p) => p.player));
  return {
    ...rest,
    settings: { ...s.settings, rounds: roundsBegun(s) + rounds },
    owesPflichtsolo: s.owesPflichtsolo.map((owes, p) => owes && !paid.has(p)),
    finished: false,
    quitRequested: s.players.map(() => false),
    endAfterDeals: null,
    endedEarly: false,
    booked: { games: s.games.length, totals: s.totals.slice(), penalties: s.penalties.length, ...(s.standInGames ? { standInGames: s.standInGames.slice() } : {}) },
  };
}

/**
 * Der noch nicht gewertete Teil einer Runde: ohne Weiterspielen die ganze Runde, sonst nur die Spiele
 * und Punkte seit dem letzten Rundenende. So zählt kein Spiel doppelt.
 */
export function unbookedPart(s: SessionState): SessionState {
  if (!s.booked) return s;
  const { booked, ...rest } = s;
  return {
    ...rest,
    games: s.games.slice(booked.games),
    totals: s.totals.map((t, p) => roundPoints(t - booked.totals[p]!)),
    penalties: s.penalties.slice(booked.penalties),
    ...(s.standInGames ? { standInGames: s.standInGames.map((n, p) => n - (booked.standInGames?.[p] ?? 0)) } : {}),
    ...(s.joined ? { joined: s.joined.map((j) => j && { ...j, games: Math.max(0, j.games - booked.games) }) } : {}),
  };
}

function finishSession(state: SessionState): SessionState {
  // Aufhören-Wunsch in der letzten Runde: Ist trotzdem alles gespielt, war das Ende nicht vorzeitig.
  const s: SessionState = state.endedEarly ? { ...state, endedEarly: nextGame({ ...state, endAfterDeals: null }) !== null } : state;
  const rules = s.settings.rules;
  const penalties: SessionState['penalties'] = [];
  if (rules.pflichtsolo && rules.pflichtsoloMode === 'strafpunkte') {
    // Bei vorzeitigem Ende zählen die angefangenen Runden. Wer später dazukam, bekommt einen kleineren Anteil.
    const rounds = s.endedEarly ? roundsBegun(s) : s.settings.rounds;
    const roundsPlayed = s.players.map((_, p) => Math.max(0, rounds - (s.joined?.[p]?.missed ?? 0)));
    s.owesPflichtsolo.forEach((owes, offender) => {
      // Wer zeitweise vom Computer vertreten wurde, bekommt keine Strafpunkte.
      if (!owes || s.excused?.[offender]) return;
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
  // Anteile wie 1/3 summieren sich in Gleitkomma nicht exakt (z. B. 3.0000000000000004): auf Hundertstel runden.
  return { ...s, totals: totals.map(roundPoints), penalties: [...s.penalties, ...penalties], finished: true };
}
