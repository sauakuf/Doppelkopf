/**
 * Skat online zu dritt: Der Gastgeber spielt die Liste auf seinem Gerät, die Mitspieler schicken nur
 * ihre Züge und bekommen nach jeder Änderung ihre eigene Sicht (nur die eigenen Karten sind echt).
 * Freie Plätze übernehmen Computer. Wer die Verbindung verliert, behält seinen Platz; nach einer
 * Abstimmung der anderen zieht ein Computer für ihn, bis er zurück ist.
 *
 * Die Verbindungen, Rückkehr nach Abbruch, Benachrichtigungen und Abstimmungen kommen vom selben Raum
 * (`HostRoom`) wie bei Doppelkopf. Hier steht nur, was Skat-eigen ist, ohne React (testbar mit eigener Uhr).
 */
import { type Card, type GameAction, type GameState, ISKO_RULES, type RuleSet, SKAT_BOT_LEVELS, WIN_AT_RANGE, type SkatBotLevel, type SkatVariant, FORMATS, createSession, sameCard, tablePlaces } from '@doppelkopf/skat-engine';
import { computeSkatMove } from '../../bot-client';
import type { HostRoom } from '../../net/room';
import { LAST_CARD_MS } from '../../table-logic';
import type { PushKind } from '../../net/push-texts';
import { moreAgreedIn, voteMoreIn } from '../../more-rounds';
import { BOT_NAMES, type SkatTable, botDelay, playerAt, isSlowJob, runSkatBotJob, skatAct, skatBotJob, skatLastCard, skatNextGame, skatPlayOn, startGame } from './skat-table';

/**
 * Skat online: höchstens vier Menschen (zu viert setzt der Geber aus), Skat zu fünft fünf. Freie Plätze
 * füllen Computer. Der Raum lässt fünf herein; normales Skat startet nur mit höchstens vier.
 */
export const SKAT_MAX_PLAYERS = 5;
/** Höchstzahl Menschen je Variante. */
export const maxHumans = (v: SkatVariant = 'normal') => (v === 'normal' ? 4 : tablePlaces(v));

export interface OnlineSkatTable extends SkatTable {
  /** Menschen, für die gerade ein Computer zieht (bis sie zurück sind). */
  standIns: number[];
  /** Der Gastgeber erlaubt den Knopf „💡 Tipp“. */
  tips?: boolean;
  /** Je Tischspieler: Spiele, die ein Computer für ihn gespielt hat (für die Rangliste). */
  standInGames?: number[];
  /** Nach „Doch weiterspielen“: `standInGames` beim letzten Ende der Liste (schon gewertet). */
  bookedStandInGames?: number[];
}

/** Gespeicherter Skat-Tisch am Server. */
export interface SavedSkatCore {
  table: OnlineSkatTable;
  ready: number[];
}

export interface OnlineSkatOptions {
  rules: RuleSet;
  rounds: number;
  /** Stärke der Computer auf freien Plätzen. */
  level: SkatBotLevel;
  /** Tipps erlaubt. */
  tips?: boolean;
  /** Skat zu fünft. */
  variant?: SkatVariant;
}

/**
 * Regeln aus einer Nachricht übernehmen (Server-Tisch): nur bekannte Schalter mit gültigen Werten, alles
 * andere wie in der Skatordnung.
 */
export function sanitizeSkatRules(raw: unknown): RuleSet {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: RuleSet = JSON.parse(JSON.stringify(ISKO_RULES)) as RuleSet;
  const bools = ['ramsch', 'ramschJungfrau', 'ramschDurchmarsch', 'schieberamsch', 'schiebenBuben', 'partner', 'kontra', 'bock', 'ramschAfterBock'] as const;
  for (const k of bools) if (typeof r[k] === 'boolean') out[k] = r[k] as boolean;
  const pick = <K extends keyof RuleSet>(k: K, allowed: readonly RuleSet[K][]) => {
    if (allowed.includes(r[k] as RuleSet[K])) out[k] = r[k] as RuleSet[K];
  };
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

const randomSeed = () => Math.floor(Math.random() * 2 ** 31);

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
  return { session, ...startGame(session, seed), levels: session.players.slice(1).map(() => o.level), seed, standIns: [], ...(o.tips ? { tips: true } : {}) };
}

// ---------------------------------------------------------------------------
// Sicht eines Mitspielers
// ---------------------------------------------------------------------------

/** Platzhalter für Karten, die man nicht sehen darf (Rückseite). Sagt nichts über die echte Karte. */
const HIDDEN: Card = { suit: 'karo', rank: '7' };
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

/** Ein Zug, der nichts Verdecktes preisgibt? (Platzhalter-Karten dürfen nie in einem Zug stehen.) */
export const isHiddenCard = (c: Card) => sameCard(c, HIDDEN);

// ---------------------------------------------------------------------------
// Ablauf beim Gastgeber
// ---------------------------------------------------------------------------

export interface SkatClock {
  set(fn: () => void, ms: number): unknown;
  clear(id: unknown): void;
}

const REAL_CLOCK: SkatClock = { set: (f, ms) => setTimeout(f, ms), clear: (id) => clearTimeout(id as ReturnType<typeof setTimeout>) };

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
export class SkatHostCore {
  table: OnlineSkatTable;
  ready: number[] = [];
  private timer: unknown = null;
  /** Zählt bei jedem Anhalten hoch: Ein Zug, der noch gerechnet wurde, gilt dann nicht mehr. */
  private run = 0;
  private thinking: { game: GameState; move: Promise<GameAction | null> } | null = null;
  private subs: (() => void)[] = [];
  /** Einmal, wenn die ganze Liste beendet ist (Server-Tisch: Rangliste). */
  onSessionFinished: ((t: OnlineSkatTable) => void) | null = null;
  /** Wartezeit der Computer (Faktor auf die Standard-Pausen, 0 in Tests). */
  tempo = 1;

  constructor(
    private room: HostRoom,
    table: OnlineSkatTable,
    private clock: SkatClock = REAL_CLOCK,
  ) {
    this.table = table;
    room.started = true;
    room.setHandlers({
      lobby: () => {},
      act: (p, action) => this.act(p, action as unknown as GameAction),
      ready: (p, game) => this.markReady(p, game),
      quit: () => {},
      vote: () => {},
      withdraw: () => {},
      more: (p, rounds) => this.more(p, rounds),
      presence: (p, online) => {
        // Zurück: Der Computer gibt den Platz wieder ab.
        if (online && this.table.standIns.includes(p)) this.setStandIn(p, false);
        else this.changed();
      },
      replace: (p) => this.setStandIn(p, true),
      computers: () => [],
    });
    this.changed();
  }

  /** Stand zum Speichern (Server-Tisch). */
  snapshot(): SavedSkatCore {
    return { table: this.table, ready: [...this.ready] };
  }

  /** Gespeicherten Tisch fortsetzen (nach einem Neustart des Servers). */
  static restore(room: HostRoom, saved: SavedSkatCore, clock: SkatClock = REAL_CLOCK): SkatHostCore {
    if (!saved?.table?.game || !saved.table.session) throw new Error('Unbekannter Skat-Stand');
    const core = new SkatHostCore(room, { ...saved.table, standIns: Array.isArray(saved.table.standIns) ? saved.table.standIns : [] }, clock);
    core.ready = Array.isArray(saved.ready) ? saved.ready.filter((x) => Number.isInteger(x)) : [];
    core.changed();
    return core;
  }

  /** Für die Anzeige beim Gastgeber. Liefert eine Abmeldung. */
  subscribe(cb: () => void): () => void {
    this.subs.push(cb);
    return () => (this.subs = this.subs.filter((f) => f !== cb));
  }

  /** Zug eines Menschen: nur für den eigenen Sitz, ungültige Züge werden verworfen. */
  act(p: number, a: GameAction): boolean {
    const t = this.table;
    if (!a || typeof a !== 'object' || a.seat !== t.next.seatPlayers.indexOf(p) || a.seat < 0) return false;
    if (t.session.players[p]?.computer) return false;
    try {
      this.set({ ...skatAct(t, a), standIns: t.standIns });
      return true;
    } catch {
      return false;
    }
  }

  /** „Nächstes Spiel“ gedrückt (`game`: Nummer des Spiels, für das es gilt). */
  markReady(p: number, game: number) {
    if (game !== this.table.session.games.length || this.ready.includes(p)) return;
    this.ready = [...this.ready, p];
    this.changed();
  }

  /** Nach dem Ende der Liste: Tischspieler `p` möchte noch `rounds` Runden weiterspielen (0 = doch nicht). */
  more(p: number, rounds: number) {
    this.set({ ...this.table, session: voteMoreIn(this.table.session, p, rounds) });
  }

  /** Wer noch „weiter“ drücken muss (verbunden und Mensch). */
  waitingFor(): number[] {
    return skatHumans(this.table).filter((h) => !this.table.session.players[h]!.computer && this.room.isOnline(h) && !this.ready.includes(h));
  }

  stop() {
    this.run++;
    if (this.timer !== null) this.clock.clear(this.timer);
    this.timer = null;
  }

  private setStandIn(p: number, on: boolean) {
    const t = this.table;
    const players = t.session.players.map((pl, i) => (i === p ? { ...pl, computer: on } : pl));
    const standIns = on ? [...new Set([...t.standIns, p])] : t.standIns.filter((x) => x !== p);
    this.set({ ...t, session: { ...t.session, players }, standIns });
  }

  private set(t: OnlineSkatTable) {
    if (t.session.games.length !== this.table.session.games.length) this.ready = [];
    const justFinished = t.session.finished && !this.table.session.finished;
    this.table = t;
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
    const t = this.table;
    if (t.game.phase === 'finished' && !t.session.finished && this.waitingFor().length === 0) {
      this.ready = [];
      // Wer gerade vertreten wird, hat dieses Spiel nicht selbst gespielt.
      const standInGames = t.session.players.map((_, i) => (t.standInGames?.[i] ?? 0) + (t.standIns.includes(i) ? 1 : 0));
      return this.set({ ...skatNextGame(t), standIns: t.standIns, standInGames });
    }
    if (t.session.more && moreAgreedIn(t.session, skatHumans(t).filter((h) => !t.session.players[h]!.computer && this.room.isOnline(h)))) {
      this.ready = [];
      return this.set({ ...skatPlayOn(t, t.session.more.rounds), ...(t.standInGames ? { bookedStandInGames: t.standInGames } : {}) });
    }
    this.room.sendState((p) => skatViewFor(t, p) as never, this.ready, [], skatAttention(t, this.ready));
    this.schedule();
    this.subs.forEach((f) => f());
  }

  private schedule() {
    this.stop();
    const t = this.table;
    const ms = botDelay(t.game);
    if (ms < 0) return;
    // Zieht kein Computer, wird nach kurzer Wartezeit die letzte Karte eines Menschen von selbst gelegt.
    const job = skatBotJob(t);
    if (job && isSlowJob(job)) {
      // Die stärkste Stufe rechnet im Hintergrund, solange die Pause läuft.
      const until = Date.now() + ms * this.tempo;
      const run = this.run;
      if (this.thinking?.game !== t.game) this.thinking = { game: t.game, move: computeSkatMove(job) };
      void this.thinking.move.then((a) => {
        if (this.run !== run) return;
        const move = a ?? skatLastCard(t);
        if (move) this.moveAfter(t, move, a ? Math.max(0, until - Date.now()) : LAST_CARD_MS);
      });
      return;
    }
    const botMove = job && runSkatBotJob(job);
    const move = botMove ?? skatLastCard(t);
    if (move) this.moveAfter(t, move, botMove ? ms * this.tempo : LAST_CARD_MS);
  }

  private moveAfter(t: OnlineSkatTable, move: GameAction, ms: number) {
    this.timer = this.clock.set(() => {
      this.timer = null;
      const cur = this.table;
      if (cur.game !== t.game) return;
      try {
        this.set({ ...skatAct(cur, move), standIns: cur.standIns });
      } catch {
        // sollte nicht vorkommen
      }
    }, ms);
  }
}
