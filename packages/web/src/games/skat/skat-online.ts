/**
 * Skat online zu dritt: Der Gastgeber spielt die Liste auf seinem Gerät, die Mitspieler schicken nur
 * ihre Züge und bekommen nach jeder Änderung ihre eigene Sicht (nur die eigenen Karten sind echt).
 * Freie Plätze übernehmen Computer. Wer die Verbindung verliert, behält seinen Platz; nach einer
 * Abstimmung der anderen zieht ein Computer für ihn, bis er zurück ist.
 *
 * Die Verbindungen, Rückkehr nach Abbruch, Benachrichtigungen und Abstimmungen kommen vom selben Raum
 * (`HostRoom`) wie bei Doppelkopf. Hier steht nur, was Skat-eigen ist, ohne React (testbar mit eigener Uhr).
 */
import type { Away } from '../away';
import { type Card, type GameAction, type GameState, ISKO_RULES, type RuleSet, SKAT_BOT_LEVELS, WIN_AT_RANGE, type SkatBotLevel, type SkatVariant, FORMATS, createRng, createSession, skatBotAction, tablePlaces, applyAction, createGame } from '@doppelkopf/skat-engine';
import { computeSkatMove } from '../../bot-client';
import type { Look } from '../../net/protocol';
import type { HostRoom } from '../../net/room';
import { hasActed, rewindTo } from '../../net/take-over';
import { LAST_CARD_MS, randomSeed } from '../../table-logic';
import type { PushKind } from '../../net/push-texts';
import { moreAgreedIn, voteMoreIn } from '../../more-rounds';
import { type TableExtras, withExtras } from '../table-extras';
import { type HostClock, REAL_CLOCK, type SavedTable, TableHost, savedReady, seatsOf, withHuman } from './host-core';
import { BOT_NAMES, type SkatTable, botDelay, playerAt, isSlowJob, runSkatBotJob, skatAct, skatBotJob, skatCanRematch, skatLastCard, skatNextGame, skatPlayOn, startGame } from './skat-table';

/**
 * Höchstzahl Menschen je Variante: normales Skat vier (zu viert setzt der Geber aus), Skat zu fünft fünf. Freie Plätze
 * füllen Computer. Der Raum lässt fünf herein (`CARD_GAMES`); normales Skat startet nur mit höchstens vier.
 */
export const maxHumans = (v: SkatVariant = 'normal') => (v === 'normal' ? 4 : tablePlaces(v));

export interface OnlineSkatTable extends SkatTable, TableExtras, Away {
  /** Menschen, für die gerade ein Computer zieht (bis sie zurück sind). */
  standIns: number[];
  /** Je Tischspieler: Spiele, die ein Computer für ihn gespielt hat (für die Rangliste). */
  standInGames?: number[];
  /** Nach „Doch weiterspielen“: `standInGames` beim letzten Ende der Liste (schon gewertet). */
  bookedStandInGames?: number[];
}

/** Gespeicherter Skat-Tisch am Server. */
export type SavedSkatCore = SavedTable<OnlineSkatTable>;

export interface OnlineSkatOptions extends TableExtras {
  rules: RuleSet;
  rounds: number;
  /** Stärke der Computer auf freien Plätzen. */
  level: SkatBotLevel;
  /** Skat zu fünft. */
  variant?: SkatVariant;
}

/**
 * Regeln aus einer Nachricht übernehmen (Server-Tisch): nur bekannte Schalter mit gültigen Werten, alles
 * andere wie in der Skatordnung.
 */
export function sanitizeSkatRules(raw: unknown): RuleSet {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: RuleSet = structuredClone(ISKO_RULES);
  const bools = ['ramsch', 'ramschJungfrau', 'ramschDurchmarsch', 'schieberamsch', 'schiebenBuben', 'partner', 'kontra', 'bock', 'ramschAfterBock'] as const;
  for (const k of bools) if (typeof r[k] === 'boolean') out[k] = r[k] as boolean;
  const pick = <K extends keyof RuleSet>(k: K, allowed: readonly RuleSet[K][]) => {
    if (allowed.includes(r[k] as RuleSet[K])) out[k] = r[k] as RuleSet[K];
  };
  if (r.rematch === true) out.rematch = true;
  pick('scoring', ['seeger-fabian', 'einfach']);
  pick('kontraWho', ['alle', 'gereizt']);
  pick('kontraUntil', ['erste-karte', 'eigene-karte']);
  pick('kontraMax', ['re', 'hirsch']);
  pick('bockStacking', ['nacheinander', 'gleichzeitig']);
  for (const [k, { min, max }] of [['soloWinAt', WIN_AT_RANGE.solo], ['partnerWinAt', WIN_AT_RANGE.partner]] as const) {
    const n = r[k];
    if (typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max) out[k] = n;
  }
  const bt = r.bockTriggers && typeof r.bockTriggers === 'object' ? (r.bockTriggers as Record<string, unknown>) : {};
  for (const k of Object.keys(out.bockTriggers) as (keyof RuleSet['bockTriggers'])[]) if (typeof bt[k] === 'boolean') out.bockTriggers[k] = bt[k] as boolean;
  return out;
}

/** Stufe aus gespeicherten oder fremden Angaben. „Zufall“ steht nicht mehr zur Wahl: Wer das eingestellt hatte, bekommt Einsteiger. */
export const sanitizeSkatLevel = (x: unknown): SkatBotLevel => (SKAT_BOT_LEVELS.includes(x as SkatBotLevel) ? (x as SkatBotLevel) : x === 'random' ? 'leicht' : 'mittel');
export const sanitizeSkatVariant = (x: unknown): SkatVariant => (typeof x === 'string' && x in FORMATS ? (x as SkatVariant) : 'normal');

/** Neue Liste für die Menschen im Raum (1–4, zu fünft 1–5); freie Plätze bekommen Computer. */
export function newOnlineSkatTable(names: readonly string[], o: OnlineSkatOptions, seed = randomSeed(), firstDealer?: number): OnlineSkatTable {
  const variant = o.variant ?? 'normal';
  const humans = names.slice(0, maxHumans(variant));
  const places = Math.max(tablePlaces(variant), humans.length);
  const settings = { playerCount: humans.length, rounds: o.rounds, rules: o.rules, ...(variant === 'normal' ? {} : { variant }) };
  const session = createSession(humans, settings, { firstDealer: firstDealer ?? Math.floor(Math.random() * places) });
  const taken = new Set(humans);
  let bot = 0;
  for (let i = humans.length; i < session.players.length; i++) {
    while (taken.has(BOT_NAMES[bot % BOT_NAMES.length]!) && bot < 10) bot++;
    session.players[i]!.name = BOT_NAMES[bot % BOT_NAMES.length]!;
    taken.add(session.players[i]!.name);
    bot++;
  }
  return withExtras({ session, ...startGame(session, seed), levels: session.players.slice(1).map(() => o.level), seed, standIns: [] }, o);
}

// ---------------------------------------------------------------------------
// Sicht eines Mitspielers
// ---------------------------------------------------------------------------

/** Platzhalter für Karten, die man nicht sehen darf (Rückseite). Sagt nichts über die echte Karte. */
export const HIDDEN: Card = { suit: 'karo', rank: '7' };
const hide = (cards: readonly Card[]): Card[] => cards.map(() => HIDDEN);

/**
 * Was Tischspieler `p` vom Tisch sehen darf: eigene Karten, gespielte Karten und alles Öffentliche.
 * Fremde Hände, Skat und gedrückte Karten sind Platzhalter, bis das Spiel beendet ist (ouvert: die
 * Hand des Alleinspielers ist offen). Der Zufallswert fürs Mischen bleibt beim Gastgeber.
 */
export function skatViewFor(t: OnlineSkatTable, p: number): OnlineSkatTable {
  const g = t.game;
  const seat = t.next.seatPlayers.indexOf(p);
  if (g.phase === 'finished') return { ...t, seed: 0 };
  const ouvert = !!g.declaration?.ouvert;
  const seesSkat = seat >= 0 && g.soloist === seat && g.pickedUp && g.kind !== 'ramsch';
  const ownDiscard = seat >= 0 && g.soloist === seat;
  const game: GameState = {
    ...g,
    initialHands: g.initialHands.map((h, s) => (s === seat ? h : [])),
    initialSkat: seesSkat ? g.initialSkat : hide(g.initialSkat),
    hands: g.hands.map((h, s) => (s === seat || (ouvert && s === g.soloist) ? h : hide(h))),
    skat: hide(g.skat),
    discarded: ownDiscard ? g.discarded : hide(g.discarded),
    actions: g.actions.map((a) => (a.type === 'discard' && a.seat !== seat ? { ...a, cards: a.cards.map(() => '?') } : a)),
  };
  return { ...t, seed: 0, game };
}

/** Tischstand für einen Zuschauer: alle Karten offen (auch der Skat), oder genau die Sicht eines Tischspielers. */
export const skatViewForWatcher = (t: OnlineSkatTable, look: Look): OnlineSkatTable => (look === 'all' ? { ...t, seed: 0 } : skatViewFor(t, look));

// ---------------------------------------------------------------------------
// Ablauf beim Gastgeber
// ---------------------------------------------------------------------------

/** Menschen am Tisch (ohne Computer auf freien Plätzen, mit vertretenen Menschen). */
const skatHumans = (t: OnlineSkatTable): number[] => t.session.players.flatMap((pl, i) => (!pl.computer || t.standIns.includes(i) ? [i] : []));

/** Wer gerade gebraucht wird: am Zug, oder nach dem Spiel noch ohne „weiter“. */
function skatAttention(t: OnlineSkatTable, ready: number[]): Map<number, PushKind> {
  const m = new Map<number, PushKind>();
  const g = t.game;
  if (g.phase === 'finished') {
    if (!t.session.finished) for (const p of skatHumans(t)) if (!ready.includes(p)) m.set(p, 'ready');
  } else if (g.turn !== null) {
    const p = playerAt(t, g.turn);
    if (!t.session.players[p]?.computer) m.set(p, 'turn');
  }
  return m;
}

/**
 * Der Tisch beim Gastgeber. Nimmt Züge vom eigenen Gerät (`act(0, …)`) und aus dem Raum an, lässt die
 * Computer ziehen und schickt jedem nach jeder Änderung seine Sicht.
 */
export class SkatHostCore extends TableHost<OnlineSkatTable, GameAction> {
  /** Zählt bei jedem Anhalten hoch: Ein Zug, der noch gerechnet wurde, gilt dann nicht mehr. */
  private run = 0;
  private thinking: { game: GameState; move: Promise<GameAction | null> } | null = null;
  /** Einmal, wenn die ganze Liste beendet ist (Server-Tisch: Rangliste). */
  onSessionFinished: ((t: OnlineSkatTable) => void) | null = null;

  constructor(room: HostRoom, table: OnlineSkatTable, clock: HostClock = REAL_CLOCK, ready: number[] = []) {
    super(room, table, clock, ready);
    this.changed();
  }

  /** Gespeicherten Tisch fortsetzen (nach einem Neustart des Servers). */
  static restore(room: HostRoom, saved: SavedSkatCore, clock: HostClock = REAL_CLOCK): SkatHostCore {
    if (!saved?.table?.game || !saved.table.session) throw new Error('Unbekannter Skat-Stand');
    return new SkatHostCore(room, { ...saved.table, standIns: saved.table.standIns ?? [] }, clock, savedReady(saved.ready));
  }

  act(p: number, a: GameAction): boolean {
    const t = this.table;
    if (!a || typeof a !== 'object' || a.seat !== t.next.seatPlayers.indexOf(p) || a.seat < 0) return false;
    if (t.session.players[p]?.computer) return false;
    return this.apply(a);
  }

  more(p: number, rounds: number) {
    this.set({ ...this.table, session: voteMoreIn(this.table.session, p, rounds) });
  }

  protected awaitsReady(game: number): boolean {
    return game === this.table.session.games.length;
  }

  protected players() {
    return this.table.session.players;
  }

  protected canRematch(): boolean {
    return skatCanRematch(this.table);
  }

  /** Wer zu viert ausgesetzt hat, wird nicht gefragt. */
  protected override played(): number[] {
    return super.played().filter((p) => this.table.next.seatPlayers.includes(p));
  }

  protected withComputer(p: number, on: boolean): OnlineSkatTable {
    const t = this.table;
    return { ...t, session: { ...t.session, players: t.session.players.map((pl, i) => (i === p ? { ...pl, computer: on } : pl)) } };
  }

  /** Bis wohin das Reizen zurückgeht, wenn jetzt jemand Tischspieler `p` ablöst. */
  private rewind(p: number): number | null {
    const t = this.table;
    const seat = t.next.seatPlayers.indexOf(p);
    if (seat < 0 || t.game.phase === 'finished') return null;
    return rewindTo(t.game.actions, seat, (s) => !t.session.players[playerAt(t, s)]!.computer, ['bid', 'hold', 'pass']);
  }

  protected override seats() {
    return seatsOf(this.table.session.players, this.table.standIns, (p) => this.rewind(p) !== null);
  }

  protected gameNo() {
    return this.table.session.games.length;
  }

  protected running() {
    return this.table.game.phase !== 'finished';
  }

  protected override begun(t: OnlineSkatTable, p: number) {
    return hasActed(t.game.actions, t.next.seatPlayers.indexOf(p));
  }

  protected taken(p: number, name: string): OnlineSkatTable {
    const t = this.table;
    const { session, game: g } = t;
    const back = this.rewind(p);
    // Für die Rangliste zählt nur, was der Neue selbst gespielt hat; was der Computer angefangen hat, ist dessen Spiel.
    const byComputer = back === null && g.phase !== 'finished' && hasActed(g.actions, t.next.seatPlayers.indexOf(p));
    const put = (list: number[] | undefined, n: number) => session.players.map((_, i) => (i === p ? n : (list?.[i] ?? 0)));
    // Ein Zug, den der Computer für diesen Platz noch rechnet, gilt nicht mehr.
    this.thinking = null;
    return {
      ...t,
      session: { ...session, players: withHuman(session.players, p, name) },
      ...(back === null ? {} : { game: g.actions.slice(0, back).reduce(applyAction, createGame(g.config, g.initialHands, g.initialSkat)) }),
      standInGames: put(t.standInGames, session.games.length + (byComputer ? 1 : 0)),
      ...(session.booked ? { bookedStandInGames: put(t.bookedStandInGames, session.booked.games) } : {}),
    };
  }

  override stop() {
    this.run++;
    super.stop();
  }

  private apply(a: GameAction): boolean {
    try {
      this.set({ ...skatAct(this.table, a), standIns: this.table.standIns });
      return true;
    } catch {
      return false;
    }
  }

  protected override set(t: OnlineSkatTable) {
    if (t.session.games.length !== this.table.session.games.length) this.ready = [];
    const justFinished = t.session.finished && !this.table.session.finished;
    this.table = t;
    this.table = this.tracked();
    if (justFinished) {
      try {
        this.onSessionFinished?.(t);
      } catch {
        // Die Rangliste darf das Spiel nie aufhalten.
      }
    }
    this.changed();
  }

  changed() {
    if (this.room.dealt(this.table.game.phase === 'finished')) return;
    const t = this.table;
    if (t.game.phase === 'finished' && !t.session.finished && this.allReady()) {
      this.ready = [];
      // Wer gerade vertreten wird, hat dieses Spiel nicht selbst gespielt.
      const standInGames = t.session.players.map((_, i) => (t.standInGames?.[i] ?? 0) + (t.standIns.includes(i) ? 1 : 0));
      return this.set({ ...skatNextGame(t, this.rematchAgreed()), standIns: t.standIns, standInGames });
    }
    if (t.session.more && moreAgreedIn(t.session, this.present())) {
      this.ready = [];
      return this.set({ ...skatPlayOn(t, t.session.more.rounds), ...(t.standInGames ? { bookedStandInGames: t.standInGames } : {}) });
    }
    this.publish((p) => skatViewFor(t, p), skatAttention(t, this.ready), () => this.schedule(), (look) => skatViewForWatcher(t, look));
  }

  private schedule() {
    this.stop();
    const t = this.table;
    const ms = botDelay(t.game);
    if (ms < 0) return;
    const job = skatBotJob(t);
    if (job && isSlowJob(job)) {
      // Die stärkste Stufe rechnet im Hintergrund, solange die Pause läuft.
      const until = Date.now() + ms * this.tempo;
      const run = this.run;
      if (this.thinking?.game !== t.game) this.thinking = { game: t.game, move: computeSkatMove(job) };
      void this.thinking.move.then((a) => {
        if (this.run !== run) return;
        if (a) this.moveAfter(t, a, Math.max(0, until - Date.now()));
        else this.waitForHuman(t);
      });
      return;
    }
    const botMove = job && runSkatBotJob(job);
    if (botMove) this.moveAfter(t, botMove, ms * this.tempo);
    else this.waitForHuman(t);
  }

  /** Ein Mensch ist am Zug: Seine letzte Karte wird von selbst gelegt, sonst gilt das Zeitlimit. */
  private waitForHuman(t: OnlineSkatTable) {
    const last = skatLastCard(t);
    if (last) return this.moveAfter(t, last, LAST_CARD_MS);
    const g = t.game;
    if (g.turn === null) return;
    const seat = g.turn;
    this.onTimeout(playerAt(t, seat), () => {
      // Kontra und Re sagt der Computer nicht im Namen eines anderen.
      const move = skatBotAction({ ...g, config: { ...g.config, rules: { ...g.config.rules, kontra: false } } }, seat, 'mittel', createRng(t.seed + g.actions.length * 7919));
      if (move && this.table.game === g) this.apply(move);
    });
  }

  private moveAfter(t: OnlineSkatTable, move: GameAction, ms: number) {
    this.later(ms, () => {
      if (this.table.game === t.game) this.apply(move);
    });
  }
}
