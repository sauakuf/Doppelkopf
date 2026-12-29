/** Tischlogik ohne React: gilt im Browser und auf dem Server gleich. */
import {
  type GameState,
  type NextGame,
  type Seat,
  type SessionState,
  addPlayer,
  createGame,
  applyAction,
  cardId,
  createSession,
  createRng,
  dealHands,
  nextGame,
  recordGame,
  rematchHands,
  type QuitChoice,
  endEarly,
  extendSession,
  quitVoteDue,
  resolveQuitVote,
  resolveTableSettings,
  setQuitRequest,
  setStandIn,
  takeOverPlayer,
  isStandingIn,
  type BotLevel,
  type BotStyle,
  type RuleSet,
  type GameAction,
  SEATS,
  botAccusation,
  tableSize,
  PLAYER_COUNT_RANGE,
} from '@doppelkopf/engine';
import type { Look } from './net/protocol';
import { type SeatInfo, hasActed, rewindTo } from './net/take-over';
import { CIRCLES, moreAgreedIn, voteMoreIn } from './more-rounds';
import { PRESETS, sanitizeRules } from './rules';
import { randomBotNames } from './bot-names';

export type Speed = 'langsam' | 'normal' | 'schnell';
/** Wartezeiten der Computergegner je Tempo (ms). */
const DELAY: Record<Speed, { card: number; trick: number }> = {
  langsam: { card: 1100, trick: 2200 },
  normal: { card: 650, trick: 1500 },
  schnell: { card: 250, trick: 700 },
};

export interface Table {
  session: SessionState;
  next: NextGame;
  game: GameState;
  /** Spielsitz (0–3) des Menschen in diesem Spiel; -1, wenn er aussetzt und zuschaut (ab 5 am Tisch, siehe `isWatching`). */
  human: Seat;
  /** Teilnehmer-Nummer dessen, der an diesem Gerät spielt. Fehlt am eigenen Tisch (dann 0). */
  me?: number;
  /** Nur Zuschauer am Online-Tisch (`me` und `human` sind dann -1): wessen Karten dieser Stand offen zeigt. */
  look?: Look;
  /** Vor dem nächsten Geben wird abgestimmt, ob und wie die Runde vorzeitig endet. */
  pendingVote?: boolean;
  /**
   * Allein gegen Computer: vorgemerkte Spielstärken (Teilnehmer → Stärke), die erst ab dem nächsten
   * Geben gelten. So lässt sich ein Computer nicht mitten im Spiel schwächer stellen, nachdem er ein
   * Solo oder eine Absage gemacht hat.
   */
  pendingLevels?: Record<number, BotLevel>;
}

/** Hat der Mensch an diesem Gerät in diesem Spiel keinen Sitz (er setzt aus oder schaut nur zu)? */
export const isWatching = (t: Pick<Table, 'human'>): boolean => t.human < 0;
/** Teilnehmer-Nummern der Menschen am Tisch (ohne die, für die gerade ein Computer zieht). */
export const humansOf = (t: Pick<Table, 'session'>): number[] => t.session.players.flatMap((p, i) => (p.computer ? [] : [i]));
/** Schaut nur zu, ohne Teilnehmer am Tisch zu sein? */
export const isSpectator = (t: Pick<Table, 'look'>): boolean => t.look !== undefined;

/**
 * Auf wessen „Weiter“ nach dem Spiel gewartet wird: auf die (verbundenen) Menschen, die mitgespielt haben.
 * Wer ausgesetzt hat, hält den Tisch nicht auf, außer es haben nur Computer gespielt.
 */
export function readyNeeded(t: Pick<Table, 'next' | 'session'>, humans: readonly number[]): number[] {
  const played = humans.filter((h) => t.next.seatPlayers.includes(h));
  // Letztes Spiel, und alle Mitspieler wollen weitere Runden: Dann entscheidet auch, wer gerade ausgesetzt hat.
  const { finished, more } = t.session;
  if (!finished && more && played.every((h) => more.yes.includes(h))) return [...humans];
  return played.length ? played : [...humans];
}

/** Wer gerade handeln muss (auch in den Armut-Phasen), oder null. */
export function actorOf(g: GameState): Seat | null {
  const c = g.contract;
  if (g.phase === 'armut-geben' && c?.type === 'armut') return c.poor;
  if (g.phase === 'armut-rueckgabe' && c?.type === 'armut') return c.partner;
  if (g.phase === 'finished') return null;
  return g.turn;
}

/**
 * Zeitlimit für den Zug, der gerade ansteht (Sekunden, 0 = keins): gilt nur für Menschen und nur, wenn
 * mindestens zwei am Tisch sitzen. Danach zieht ein Computer (Mittel) für den Spieler.
 */
export function moveLimitSec(t: Table): number {
  const actor = actorOf(t.game);
  if (actor === null || isComputerSeat(t, actor) || humansOf(t).length < 2) return 0;
  return Math.max(0, t.game.config.rules.moveTimeSec ?? 0);
}

/** Pause, bevor ein Computer „Falsch bedient!“ ruft (ms). */
export const ACCUSE_MS = 900;

/** So lange wartet der Tisch auf die letzte Handkarte eines Menschen, dann wird sie von selbst gelegt (ms). */
export const LAST_CARD_MS = 2_000;

/** Wer am Zug ist, hat nur noch eine Karte: der einzig mögliche Zug. Sonst null. */
export function lastCardPlay(g: GameState): GameAction | null {
  if (g.phase !== 'playing' || g.turn === null) return null;
  const hand = g.hands[g.turn]!;
  return hand.length === 1 ? { type: 'play', seat: g.turn, card: cardId(hand[0]!) } : null;
}

/** Startwert zum Mischen, nicht vorhersagbar. */
export function randomSeed(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0]!;
}

/** `rematch`: das eben beendete Spiel, dessen Karten noch einmal gegeben werden. */
function startGame(session: SessionState, seed: number, rematch?: Pick<Table, 'game' | 'next'>): Table | null {
  const next = nextGame(session);
  if (!next) return null;
  // Computer der Stufe „random+“ dürfen falsch bedienen.
  const revoke = next.seatPlayers.map((p) => session.players[p]!.level === 'random+');
  if (revoke.some(Boolean)) next.config = { ...next.config, revokeAllowed: revoke as [boolean, boolean, boolean, boolean] };
  if (rematch) next.rematch = true;
  const game = createGame(next.config, rematch ? rematchHands(rematch.game.initialHands, rematch.next.seatPlayers, next.seatPlayers) : dealHands(seed, next.config.rules));
  return { session, next, game, human: next.seatPlayers.indexOf(0) as Seat };
}

/** Einstellungen beim Anlegen einer Runde. */
export interface RoundOptions {
  /** Teilnehmer am Tisch, 4–7 (Standard 4). Freie Plätze bekommen Computer; ab 5 wird reihum ausgesetzt. */
  seats?: number;
  /** Stärke der Computer, der Reihe nach (fehlende: Mittel). */
  levels?: BotLevel[];
  /** Spielweise (Persönlichkeit) der Computer, der Reihe nach. */
  styles?: BotStyle[];
  /** Spielregeln der Runde (Standard: Hausregeln mit Pflichtsolo). */
  rules?: RuleSet;
}

/** Sitzt auf diesem Spielsitz ein Computer? (Online: Menschen auf anderen Geräten ziehen selbst.) */
export function isComputerSeat(t: Table, seat: Seat): boolean {
  return t.session.players[t.next.seatPlayers[seat]!]?.computer ?? true;
}

/**
 * Ruft gerade ein Computer „Falsch bedient!“? (Nur an Tischen, die Falschbedienen erlauben; Mittel bemerkt es
 * in der Hälfte der Fälle, Schwer immer, sobald es aus den gelegten Karten beweisbar ist.)
 */
export function botAccusationOf(t: Table): GameAction | null {
  if (t.pendingVote || t.session.finished) return null;
  for (const seat of SEATS) {
    if (!isComputerSeat(t, seat)) continue;
    const a = botAccusation(t.game, seat, levelOf(t, seat));
    if (a) return a;
  }
  return null;
}

/** Stärke des Computers auf Spielsitz `seat` (alte Spielstände ohne Angabe: leicht; das entfallene „profi2“: Profi). */
export function levelOf(t: Table, seat: Seat): BotLevel {
  const level = t.session.players[t.next.seatPlayers[seat]!]?.level ?? 'leicht';
  return (level as string) === 'profi2' ? 'profi' : level;
}

/** Neuer Tisch: der Mensch (Index 0) gegen Computergegner (drei, auf Wunsch bis sechs). */
export const newTable = (name: string, rounds: number, seed?: number, opts?: RoundOptions): Table => newOnlineTable([name || 'Du'], rounds, seed, opts);

/** Regeln am Online-Tisch: die Standardvorlage, dazu wem die Gewinnchance gezeigt wird. */
export function onlineRules(winChance: number[] = [], moveTimeSec = 0, base: unknown = PRESETS[0]!.rules, tips: number[] = []): RuleSet {
  return {
    ...sanitizeRules(base),
    winChancePlayers: [...new Set(winChance)].sort(),
    tipsPlayers: [...new Set(tips)].filter((x) => Number.isInteger(x) && x >= 0 && x < PLAYER_COUNT_RANGE.max).sort(),
    moveTimeSec: [0, 30, 60, 120].includes(moveTimeSec) ? moveTimeSec : 0,
  };
}

/**
 * Gegen Computer: die eigene letzte Karte zurücknehmen, solange ihr Stich noch nicht voll ist. Was danach
 * kam (Karten und Ansagen der Computer), fällt mit weg. null, wenn es nichts zurückzunehmen gibt.
 */
export function undoLastPlay(t: Table): Table | null {
  const g = t.game;
  if (!g.config.rules.undoAllowed || g.phase !== 'playing' || !g.currentTrick?.plays.some((p) => p.seat === t.human)) return null;
  let idx = -1;
  g.actions.forEach((a, i) => {
    if (a.type === 'play' && a.seat === t.human) idx = i;
  });
  if (idx < 0) return null;
  let s = createGame(g.config, g.initialHands);
  for (const a of g.actions.slice(0, idx)) s = applyAction(s, a);
  return { ...t, game: s };
}

/** Online-Tisch: Gastgeber (Index 0) und Mitspieler, freie Plätze bekommen Computer. */
export function newOnlineTable(names: string[], rounds: number, seed = randomSeed(), opts: RoundOptions = {}): Table {
  const rules = opts.rules ?? PRESETS[0]!.rules;
  const settings = resolveTableSettings({ playerCount: names.length, rounds, rules });
  const seats = tableSize(names.length, opts.seats);
  const session = createSession(names, settings, { seats, firstDealer: seed % seats, levels: opts.levels, styles: opts.styles, botNames: randomBotNames(seats - names.length, names, createRng(seed ^ 0x5eed)) });
  return startGame(session, seed)!;
}

/** Was vor dem Start eines Online-Tischs eingestellt wird (Warteraum des Gastgebers, Startnachricht an den Server). */
export interface OnlineSetup {
  /** Teilnehmer am Tisch, 4–7; sitzen mehr Menschen im Warteraum, zählen die. */
  seats?: number;
  rounds: number;
  /** Stärke und Spielweise aller Computer. */
  level: BotLevel;
  style: BotStyle;
  /** Wem die Gewinnchance gezeigt wird und wer Tipps bekommt (Teilnehmer-Nummern). */
  winChance: number[];
  tips: number[];
  /** Zeitlimit je Zug in Sekunden (0 = aus). */
  moveTime: number;
  /** Regeln, wie sie ankommen; sie werden geprüft und ergänzt. */
  rules?: unknown;
}

/** Online-Tisch mit diesen Einstellungen eröffnen. */
export function startOnlineTable(names: string[], o: OnlineSetup, seed?: number): Table {
  const forAll = <T>(x: T): T[] => Array(PLAYER_COUNT_RANGE.max).fill(x);
  return newOnlineTable(names, o.rounds, seed, { seats: o.seats, levels: forAll(o.level), styles: forAll(o.style), rules: onlineRules(o.winChance, o.moveTime, o.rules ?? undefined, o.tips) });
}

/**
 * Beendetes Spiel in die Spielrunde übernehmen und das nächste geben (oder die Runde beenden).
 * Möchte jemand aufhören, wird vorher abgestimmt (`pendingVote`).
 */
export function advance(t: Table, seed = randomSeed()): Table {
  if (t.game.phase !== 'finished' || t.pendingVote) return t;
  // Vorgemerkte Spielstärken erst nach dem Verbuchen übernehmen: Das beendete Spiel lief noch mit den alten.
  const { rematch: _wishes, ...recorded } = recordGame(t.session, t.game, t.next);
  const session = withPendingLevels(recorded, t.pendingLevels);
  const { pendingLevels: _, ...rest } = t;
  if (quitVoteDue(session)) return { ...rest, session, pendingVote: true };
  return startGame(session, seed, rematchAgreed(t) ? t : undefined) ?? { ...rest, session };
}

/** Hausregel Revanche: Kann man nach diesem Spiel dieselben Karten noch einmal verlangen? */
export function rematchPossible(t: Table): boolean {
  const s = t.session;
  if (!s.settings.rules.rematch || t.game.phase !== 'finished' || t.game.result?.scoring === 'kein-spiel') return false;
  if (s.finished || s.replay || t.pendingVote || (s.quitRequested ?? []).some(Boolean)) return false;
  return nextGame(recordGame(s, t.game, t.next)) !== null;
}

/** Teilnehmer `p` möchte die Revanche (oder doch nicht). Nur wer mitgespielt hat, zählt. */
export function wishRematch(t: Table, p: number, on: boolean): Table {
  if (!rematchPossible(t) || !t.next.seatPlayers.includes(p)) return t;
  const others = (t.session.rematch ?? []).filter((x) => x !== p);
  return { ...t, session: { ...t.session, rematch: on ? [...others, p] : others } };
}

/** Wollen alle Menschen, die mitgespielt haben, die Revanche? */
export function rematchAgreed(t: Table): boolean {
  const played = humansOf(t).filter((h) => t.next.seatPlayers.includes(h));
  return played.length > 0 && rematchPossible(t) && played.every((h) => t.session.rematch?.includes(h));
}

function withPendingLevels(s: SessionState, pending: Record<number, BotLevel> | undefined): SessionState {
  if (!pending || !Object.keys(pending).length) return s;
  return { ...s, players: s.players.map((p, i) => (p.computer && pending[i] ? { ...p, level: pending[i] } : p)) };
}

/**
 * Allein gegen Computer: Spielstärke für das nächste Geben vormerken (`player` -1 = alle Computer).
 * Die gleiche Stärke wie jetzt nimmt eine Vormerkung zurück.
 */
export function queueBotLevel(t: Table, player: number, level: BotLevel): Table {
  const targets = levelTargets(t).filter((i) => player === -1 || i === player);
  if (!targets.length) return t;
  const pendingLevels = { ...t.pendingLevels };
  for (const i of targets) {
    if ((t.session.players[i]!.level ?? 'mittel') === level) delete pendingLevels[i];
    else pendingLevels[i] = level;
  }
  const { pendingLevels: _, ...rest } = t;
  return Object.keys(pendingLevels).length ? { ...rest, pendingLevels } : rest;
}

/** Stärke, die ein Computer ab dem nächsten Geben hat (vorgemerkt oder unverändert). */
export const nextLevelOf = (t: Table, player: number): BotLevel => t.pendingLevels?.[player] ?? t.session.players[player]?.level ?? 'mittel';

/** Abstimmung auswerten und danach geben oder die Runde beenden. */
export function resolveVote(t: Table, votes: readonly QuitChoice[], seed = randomSeed()): Table {
  if (!t.pendingVote) return t;
  const session = resolveQuitVote(t.session, votes);
  return startGame(session, seed) ?? { ...t, session, pendingVote: false };
}

/** Alle Aufhören-Wünsche zurückgenommen: ohne Abstimmung weitergeben. */
export function withdrawVote(t: Table, seed = randomSeed()): Table {
  if (!t.pendingVote) return t;
  const session = { ...t.session, quitRequested: t.session.players.map(() => false) };
  return startGame(session, seed) ?? { ...t, session, pendingVote: false };
}

/** Teilnehmer `p` möchte doch nicht aufhören. Will es niemand mehr, fällt die Abstimmung aus. */
export function withdrawQuit(t: Table, p: number): Table {
  const next = { ...t, session: setQuitRequest(t.session, p, false) };
  return t.pendingVote && !next.session.quitRequested!.some(Boolean) ? withdrawVote(next) : next;
}

/**
 * Der Mensch sitzt allein mit Computern am Tisch und entscheidet selbst, wie die Runde endet.
 * Das laufende Spiel wird noch zu Ende gespielt. Ist es schon beendet und soll sofort Schluss
 * sein, wird es verbucht und die Runde abgeschlossen.
 */
export function quitAlone(t: Table, choice: QuitChoice): Table {
  if (t.session.finished || t.pendingVote) return t;
  const session = endEarly(t.session, choice, true);
  const out = { ...t, session };
  return t.game.phase === 'finished' && nextGame(recordGame(session, t.game, t.next)) === null ? advance(out) : out;
}

/** Nach dem Rundenende doch weiterspielen: noch `rounds` Umläufe, gleich die nächste Runde geben. */
export function playOn(t: Table, rounds: number, seed = randomSeed()): Table {
  if (!t.session.finished || t.session.replay || !CIRCLES.includes(rounds)) return t;
  return startGame(extendSession(t.session, rounds), seed) ?? t;
}

/** Das letzte Spiel ist aus, aber noch nicht verbucht: Danach kommt die Siegerehrung. */
export const atLastGame = (t: Table): boolean =>
  t.game.phase === 'finished' && !t.pendingVote && !t.session.finished && nextGame(recordGame(t.session, t.game, t.next)) === null;

/** Kann man nach dem letzten Spiel statt der Siegerehrung noch einen Umlauf wählen? Nicht, wenn das Aufhören schon beschlossen ist. */
export const canAddCircle = (t: Table): boolean => !t.session.replay && t.session.endAfterDeals == null && atLastGame(t);

/**
 * Teilnehmer `p` möchte noch `rounds` Umläufe weiterspielen (0 = doch nicht). Geht nach dem Rundenende und, mit genau
 * einem Umlauf, schon in der Abrechnung des letzten Spiels.
 */
export function voteMore(t: Table, p: number, rounds: number): Table {
  if (t.session.replay) return t;
  if (t.session.finished) return { ...t, session: voteMoreIn(t.session, p, rounds, CIRCLES) };
  if (!canAddCircle(t)) return t;
  return { ...t, session: { ...voteMoreIn({ ...t.session, finished: true }, p, rounds, [1]), finished: false } };
}

/** Sind alle verbundenen Menschen fürs Weiterspielen? */
export const moreAgreed = (t: Table, humans: readonly number[]): boolean => moreAgreedIn(t.session, humans);

/**
 * Online weiter nach dem Spiel (`advance`). War es das letzte und wollen nicht alle Verbundenen weitere Runden, verfallen
 * die Wünsche: Sonst ginge es ungefragt weiter, sobald jemand nach der Siegerehrung den Tisch verlässt.
 */
export function advanceOnline(t: Table, humans: readonly number[]): Table {
  const next = advance(t);
  if (!next.session.more || moreAgreed(next, humans)) return next;
  const { more: _, ...session } = next.session;
  return { ...next, session };
}

/** Online: So lange steht das verbuchte Rundenende, bevor weitere Runden beginnen. Alle Geräte zählen die Partie dann als beendet. */
export const PLAY_ON_MS = 1000;

/** Spielstärke eines Computers in der laufenden Runde ändern; gilt ab dem nächsten Zug. */
export function setBotLevel(t: Table, player: number, level: BotLevel): Table {
  const p = t.session.players[player];
  if (!p?.computer || p.level === level) return t;
  const players = t.session.players.map((q, i) => (i === player ? { ...q, level } : q));
  return { ...t, session: { ...t.session, players } };
}

/** Computergegner, deren Spielstärke man ändern kann (ohne Vertretungen für Menschen ohne Verbindung). */
export function levelTargets(t: Table): number[] {
  return t.session.players.flatMap((p, i) => (p.computer && !isStandingIn(t.session, i) ? [i] : []));
}

/** Abstimmung über die Spielstärke angenommen: einen Computer (oder alle, `target` -1) umstellen. */
export function applyLevelVote(t: Table, target: number, level: BotLevel): Table {
  const targets = levelTargets(t);
  return (target === -1 ? targets : targets.filter((i) => i === target)).reduce((x, i) => setBotLevel(x, i, level), t);
}

/** Der Mensch (Teilnehmer 0) möchte aufhören oder nimmt den Wunsch zurück. */
export const toggleQuit = (t: Table): Table => ({
  ...t,
  session: setQuitRequest(t.session, 0, !(t.session.quitRequested?.[0] ?? false)),
});

/** Eindeutige Nummer des laufenden Spiels innerhalb der Spielrunde. */
export const gameKeyOf = (t: Table): number => t.session.games.length;

/** Pause, bevor ein Computergegner zieht: nach einem Stich länger, nach einer Ansage bis die Sperre endet. */
export function botDelay(g: GameState, speed: Speed, blockUntil: number, now: number, revealUntil = 0): number {
  const d = DELAY[speed];
  const trickJustDone = g.phase === 'playing' && g.currentTrick?.plays.length === 0 && g.tricks.length > 0;
  let wait = trickJustDone ? d.trick : g.phase === 'reservations' ? d.card / 2 : d.card;
  if (g.phase === 'playing') wait = Math.max(wait, blockUntil - now + 150);
  // Die erste Karte legt ein Computer erst, wenn alle die Vorbehalte lesen konnten.
  if (g.phase === 'playing' && laidCount(g) === 0) wait = Math.max(wait, revealUntil - now + 150);
  return wait;
}

/** So lange steht die Übersicht der Vorbehalte mindestens in der Tischmitte (ms). */
export const REVEAL_MS = 5000;

/** Wie viele Karten in diesem Spiel schon liegen. */
export const laidCount = (g: Pick<GameState, 'tricks' | 'currentTrick'>): number => g.tricks.reduce((n, t) => n + t.plays.length, g.currentTrick?.plays.length ?? 0);

/** Haben alle gemeldet und steht das Spiel fest, bei einer Hochzeit samt Findungsstich? (Bei einer Vorführung gibt es keine Abfrage.) */
export const allDeclared = (g: GameState): boolean => g.phase !== 'reservations' && g.phase !== 'hochzeit-stich' && g.phase !== 'finished' && g.reservations.every((r) => r !== null);

/** Meldet einmal je Spiel, dass gerade der Letzte gesund oder Vorbehalt gesagt hat (nicht nach dem Neuladen). */
export function declaredTracker() {
  let seen = { key: -1, done: false };
  return (key: number, done: boolean): boolean => {
    const fresh = key === seen.key && done && !seen.done;
    seen = { key, done };
    return fresh;
  };
}

/** Zählt An- und Absagen je Spiel mit und meldet, ob seit dem letzten Aufruf eine neue dazukam. */
export function announcementTracker() {
  let seen = { key: -1, count: 0 };
  return (key: number, count: number): boolean => {
    const fresh = key === seen.key && count > seen.count;
    seen = { key, count };
    return fresh;
  };
}

/**
 * Für einen Spieler zieht ein Computer (Mittel) oder wieder er selbst. Der Computer spielt kein
 * Pflichtsolo für ihn, auch nicht im laufenden Spiel.
 */
export function withComputer(t: Table, p: number, on: boolean): Table {
  const session = setStandIn(t.session, p, on);
  const seat = t.next.seatPlayers.indexOf(p);
  if (!on || seat < 0 || !t.game.config.owesPflichtsolo[seat]) return { ...t, session };
  const owesPflichtsolo = t.game.config.owesPflichtsolo.map((o, i) => o && i !== seat) as typeof t.game.config.owesPflichtsolo;
  return { ...t, session, game: { ...t.game, config: { ...t.game.config, owesPflichtsolo } }, next: { ...t.next, config: { ...t.next.config, owesPflichtsolo } } };
}

/** Bis zu welcher Aktion das Spiel zurückgeht, wenn Teilnehmer `p` jetzt den Platz seines Computers übernimmt (null: gar nicht). */
function rewindFor(t: Table, p: number): number | null {
  const seat = t.next.seatPlayers.indexOf(p);
  if (seat < 0 || t.game.phase === 'finished') return null;
  return rewindTo(t.game.actions, seat, (s) => !isComputerSeat(t, s as Seat), ['declare', 'hochzeit-finding']);
}

/** Die Plätze am Tisch für den Raum: Wo kann noch jemand einsteigen? */
export const seatInfos = (t: Table): SeatInfo[] => {
  const free = levelTargets(t);
  return t.session.players.map(({ name }, p) => ({ name, computer: free.includes(p), ...(free.includes(p) && rewindFor(t, p) !== null ? { again: true } : {}) }));
};

/** Regeln mit dem Neuen auf Platz `p`: Tipps und Gewinnchance bekommt er, wenn alle anderen Menschen sie auch haben. */
function helpFor(t: Table, p: number): (r: RuleSet) => RuleSet {
  const humans = humansOf(t);
  const share = (list: number[]) => (humans.length && humans.every((h) => list.includes(h)) ? [...list, p].sort() : list);
  return (r) => ({ ...r, winChancePlayers: share(r.winChancePlayers), ...(r.tipsPlayers ? { tipsPlayers: share(r.tipsPlayers) } : {}) });
}

/** So viele Menschen können noch auf zusätzlichen Plätzen dazukommen (ab 5 am Tisch setzt reihum jemand aus). */
export const extraSeats = (t: Table): number => PLAYER_COUNT_RANGE.max - t.session.players.length;

/** Kann gerade jemand dazukommen? Nur frisch gegeben, und nicht in einer Revanche: Dort stehen die Karten schon fest. */
export const canAddSeat = (t: Table): boolean => extraSeats(t) > 0 && t.game.phase !== 'finished' && t.game.actions.length === 0 && !t.next.rematch;

/** Online: Ein Mensch kommt auf einem zusätzlichen Platz dazu. Das eben gegebene Spiel wird mit ihm neu gegeben. */
export function addSeat(t: Table, name: string, seed = randomSeed()): Table {
  if (!canAddSeat(t)) return t;
  const withHelp = helpFor(t, t.session.players.length);
  const session = addPlayer(t.session, name);
  return { ...t, ...startGame({ ...session, settings: { ...session.settings, rules: withHelp(session.settings.rules) } }, seed) };
}

/**
 * Online: Ein Mensch steigt am laufenden Tisch ein und übernimmt den Computer `p`. Hat bisher kein Mensch mehr getan
 * als anzusagen, geht das Spiel vor die erste Meldung des Computers zurück, und der Neue sagt selbst an.
 */
export function takeOverSeat(t: Table, p: number, name: string): Table {
  if (!levelTargets(t).includes(p)) return t;
  const seat = t.next.seatPlayers.indexOf(p);
  const back = rewindFor(t, p);
  const byComputer = back === null && t.game.phase !== 'finished' && hasActed(t.game.actions, seat);
  const withHelp = helpFor(t, p);
  const config = { ...t.game.config, rules: withHelp(t.game.config.rules) };
  const session = takeOverPlayer(t.session, p, name, byComputer);
  return {
    ...t,
    session: { ...session, settings: { ...session.settings, rules: withHelp(session.settings.rules) } },
    next: { ...t.next, config: { ...t.next.config, rules: withHelp(t.next.config.rules) } },
    game: back === null ? { ...t.game, config } : t.game.actions.slice(0, back).reduce(applyAction, createGame(config, t.game.initialHands)),
  };
}

/**
 * Wer am Tisch gerade gebraucht wird (Teilnehmer-Nummer → Anlass), für Benachrichtigungen:
 * wer am Zug ist, wem nach dem Spiel das „Weiter“ fehlt, wessen Stimme beim Aufhören fehlt.
 * Computer (auch vertretungsweise) werden nie gebraucht.
 */
export function attentionOf(t: Table, ready: readonly number[], votes: readonly number[]): Map<number, 'turn' | 'ready' | 'vote'> {
  const out = new Map<number, 'turn' | 'ready' | 'vote'>();
  const humans = humansOf(t);
  if (t.session.finished) return out;
  if (t.pendingVote) {
    for (const h of humans) if (!votes.includes(h)) out.set(h, 'vote');
    return out;
  }
  if (t.game.phase === 'finished') {
    for (const h of readyNeeded(t, humans)) if (!ready.includes(h)) out.set(h, 'ready');
    return out;
  }
  const seat = actorOf(t.game);
  if (seat === null) return out;
  const p = t.next.seatPlayers[seat];
  if (p !== undefined && humans.includes(p)) out.set(p, 'turn');
  return out;
}
