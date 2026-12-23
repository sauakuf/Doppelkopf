/**
 * Bauernskat online für zwei Menschen. Wie bei Skat (`skat-online.ts`) spielt der Gastgeber oder der Server,
 * jeder bekommt nur seine Sicht: Verdeckte Karten der Stapel sind Platzhalter, auch die eigenen.
 * Teilnehmer 0 (eröffnet den Tisch) sitzt auf Sitz 0, der andere auf Sitz 1. Ein Computer zieht nur als
 * Vertretung, wenn jemand die Verbindung verliert; diesen Platz kann ein Dritter übernehmen. Ohne React (testbar mit eigener Uhr).
 */
import { type BauernAction, type BauernBotLevel, type BauernRules, type BauernSeat, type BauernState, BAUERN_RULES, bauernBotAction, createRng, legalBauernKontra, otherBauernSeat } from '@doppelkopf/skat-engine';
import type { HostRoom } from '../../net/room';
import type { PushKind } from '../../net/push-texts';
import type { SeatInfo } from '../../net/take-over';
import { type MoreVote, moreAgreedIn, voteMoreIn } from '../../more-rounds';
import { LAST_CARD_MS } from '../../table-logic';
import { fresh } from '../rematch';
import { type TableExtras, withExtras } from '../table-extras';
import { type HostClock, REAL_CLOCK, type SavedTable, TableHost, savedReady, withHuman } from './host-core';
import { HIDDEN } from './skat-online';
import { type BauernTable, BAUERN_GAMES, BAUERN_MORE_GAMES, bauernAct, bauernCanRematch, bauernDelay, bauernFinished, bauernLastCard, bauernNextGame, bauernPlayOn, newBauernTable } from './skat-table';

export const BAUERN_PLAYERS = 2;

/** So lange wartet die erste Karte nach der Ansage, damit der Gegner Kontra sagen kann. */
export const KONTRA_MS = 4000;

/** Stärke des Computers, der jemanden ohne Verbindung vertritt. */
const STAND_IN_LEVEL: BauernBotLevel = 'mittel';

export interface OnlineBauernTable extends BauernTable, TableExtras {
  players: { name: string; computer: boolean }[];
  /** Menschen, für die gerade ein Computer zieht (bis sie zurück sind). */
  standIns: number[];
  /** Nach der Ansage: Der Gegner darf noch kurz Kontra sagen, die erste Karte wartet. */
  kontraWait?: boolean;
  /** Nach dem Ende der Partie: Vorschlag, noch so viele Spiele (`rounds`) weiterzuspielen. */
  more?: MoreVote;
}

/** Gespeicherter Bauernskat-Tisch am Server. */
export type SavedBauernCore = SavedTable<OnlineBauernTable>;

/** Regeln aus einer Nachricht übernehmen (Server-Tisch): nur bekannte Schalter mit gültigen Werten. */
export function sanitizeBauernRules(raw: unknown): BauernRules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: BauernRules = { ...BAUERN_RULES };
  if (r.scoring === 'spielwert' || r.scoring === 'einfach') out.scoring = r.scoring;
  for (const k of ['passen', 'ramsch', 'nullspiel', 'kontra'] as const) if (typeof r[k] === 'boolean') out[k] = r[k] as boolean;
  if (r.rematch === true) out.rematch = true;
  if (!out.passen) out.ramsch = false;
  return out;
}

export const sanitizeBauernGames = (n: unknown): number => ((BAUERN_GAMES as readonly unknown[]).includes(n) ? (n as number) : 10);

export function newOnlineBauernTable(names: readonly string[], o: { rules: BauernRules; games: number } & TableExtras, seed?: number): OnlineBauernTable {
  if (names.length !== BAUERN_PLAYERS) throw new Error('Bauernskat braucht genau zwei Spieler');
  return withExtras({ ...newBauernTable(o.rules, STAND_IN_LEVEL, o.games, seed), players: names.map((name) => ({ name, computer: false })), standIns: [] }, o);
}

/**
 * Was am Tisch offen liegt. Das ist für beide und für Zuschauer gleich, denn auch die eigenen unteren Karten kennt man nicht:
 * offene und gespielte Karten, vor der Ansage nur die ersten vier offenen je Spieler. Nach dem Spiel ist alles offen.
 */
export function bauernView(t: OnlineBauernTable): OnlineBauernTable {
  const g = t.game;
  if (g.phase === 'finished') return { ...t, seed: 0 };
  const open = (i: number) => g.phase !== 'declare' || i < 4;
  const game: BauernState = {
    ...g,
    initialDeal: {
      hidden: g.initialDeal.hidden.map((cs) => cs.map(() => HIDDEN)),
      open: g.initialDeal.open.map((cs) => cs.map((c, i) => (open(i) ? c : HIDDEN))),
    },
    stacks: g.stacks.map((side) => side.map((st, i) => ({ ...st, top: st.top && !open(i) ? HIDDEN : st.top, bottom: st.bottom && !st.bottomOpen ? HIDDEN : st.bottom }))),
  };
  return { ...t, seed: 0, game };
}

/** Der Tisch beim Gastgeber oder am Server: nimmt Züge an, vertritt Abwesende und verteilt den Stand. */
export class BauernHostCore extends TableHost<OnlineBauernTable, BauernAction> {
  constructor(room: HostRoom, table: OnlineBauernTable, clock: HostClock = REAL_CLOCK, ready: number[] = []) {
    super(room, table, clock, ready);
    this.changed();
  }

  /** Gespeicherten Tisch fortsetzen (nach einem Neustart des Servers). */
  static restore(room: HostRoom, saved: SavedBauernCore, clock: HostClock = REAL_CLOCK): BauernHostCore {
    if (!saved?.table?.game || !Array.isArray(saved.table.players)) throw new Error('Unbekannter Bauernskat-Stand');
    return new BauernHostCore(room, saved.table, clock, savedReady(saved.ready));
  }

  act(p: number, a: BauernAction): boolean {
    const t = this.table;
    if (!a || typeof a !== 'object' || a.seat !== p || !t.players[p] || t.players[p]!.computer) return false;
    if (a.type === 'play' && t.kontraWait) return false;
    try {
      this.apply(a);
      return true;
    } catch {
      return false;
    }
  }

  more(p: number, games: number) {
    const { more } = voteMoreIn(this.moreSession(), p, games, BAUERN_MORE_GAMES);
    this.set({ ...this.table, more });
  }

  protected awaitsReady(game: number): boolean {
    return this.table.game.phase === 'finished' && !bauernFinished(this.table) && game === this.table.history.length;
  }

  protected players() {
    return this.table.players;
  }

  protected canRematch(): boolean {
    return bauernCanRematch(this.table);
  }

  protected present(): number[] {
    return this.table.players.flatMap((pl, i) => (!pl.computer && this.room.isOnline(i) ? [i] : []));
  }

  protected withComputer(p: number, on: boolean): OnlineBauernTable {
    return { ...this.table, players: this.table.players.map((pl, i) => (i === p ? { ...pl, computer: on } : pl)) };
  }

  /** Computer auf eigene Rechnung gibt es hier nicht; frei ist nur der Platz von jemandem, der gerade vertreten wird. */
  protected override seats(): SeatInfo[] {
    return this.table.players.map(({ name }, p) => ({ name, computer: false, ...(this.table.standIns.includes(p) ? { vacant: true } : {}) }));
  }

  /**
   * Der Neue spielt vom jetzigen Stand weiter. Anders als bei Skat beginnt das Ansagen nie neu: Nach der Ansage liegen alle
   * offenen Karten da, wer dann noch einmal wählen dürfte, wüsste zu viel.
   */
  protected override taken(p: number, name: string): OnlineBauernTable {
    const t = this.table;
    return { ...t, players: withHuman(t.players, p, name), standIns: t.standIns.filter((x) => x !== p) };
  }

  private moreSession() {
    return { finished: bauernFinished(this.table), players: this.table.players, more: this.table.more };
  }

  private apply(a: BauernAction) {
    const { kontraWait: _, ...t } = { ...this.table, ...bauernAct(this.table, a) };
    // Nur ein Mensch braucht Bedenkzeit; ein vertretender Computer sagt sein Kontra beim nächsten Zug.
    const other = otherBauernSeat(a.seat);
    const wait = a.type === 'declare' && !t.players[other]!.computer && legalBauernKontra(t.game, other).length > 0;
    this.set(wait ? { ...t, kontraWait: true } : t);
  }

  changed() {
    if (this.room.dealt(this.table.game.phase === 'finished')) return;
    const t = this.table;
    if (t.game.phase === 'finished' && !bauernFinished(t) && this.allReady()) {
      this.ready = [];
      return this.set({ ...fresh(t), ...bauernNextGame(t, this.rematchAgreed()) });
    }
    if (t.more && moreAgreedIn(this.moreSession(), this.present())) {
      const { more, ...rest } = t;
      return this.set({ ...rest, ...bauernPlayOn(rest, more.rounds) });
    }
    const view = bauernView(t);
    this.publish(() => view, this.attention(), () => this.schedule(), () => view);
  }

  /** Wer gerade gebraucht wird: am Zug, oder nach dem Spiel noch ohne „weiter“. */
  private attention(): Map<number, PushKind> {
    const t = this.table;
    const m = new Map<number, PushKind>();
    if (t.game.phase === 'finished') {
      if (!bauernFinished(t)) t.players.forEach((_, p) => !this.ready.includes(p) && m.set(p, 'ready'));
    } else if (t.game.turn !== null && !t.players[t.game.turn]!.computer) m.set(t.game.turn, 'turn');
    return m;
  }

  /** Zug eines vertretenden Computers (auch Kontra/Re außer der Reihe). */
  private botMove(): BauernAction | null {
    const t = this.table;
    const g = t.game;
    const bots = t.players.flatMap((pl, i) => (pl.computer ? [i as BauernSeat] : [])).sort((a, b) => Number(b === g.turn) - Number(a === g.turn));
    for (const s of bots) {
      const a = bauernBotAction(g, s, t.level, createRng(t.seed + g.actions.length * 7919));
      if (a) return a;
    }
    return null;
  }

  /** Jede Änderung am Tisch plant neu, der Wecker gilt also immer für den aktuellen Stand. */
  private schedule() {
    this.stop();
    const t = this.table;
    const g = t.game;
    if (g.phase === 'finished') return;
    if (t.kontraWait) {
      this.later(KONTRA_MS, () => {
        const { kontraWait: _, ...rest } = this.table;
        this.set(rest);
      });
      return;
    }
    const bot = this.botMove();
    // Zieht kein Computer, wird nach kurzer Wartezeit die letzte Karte eines Menschen von selbst gelegt.
    const move = bot ?? (g.turn !== null && !t.players[g.turn]!.computer ? bauernLastCard(t, g.turn) : null);
    if (move) return this.later(bot ? bauernDelay(g) * this.tempo : LAST_CARD_MS, () => this.apply(move));
    this.onTimeout(g.turn, () => {
      // Kontra und Re sagt der Computer nicht im Namen eines anderen.
      const a = bauernBotAction({ ...g, config: { ...g.config, rules: { ...g.config.rules, kontra: false } } }, g.turn!, 'mittel', createRng(t.seed + g.actions.length * 7919));
      if (a) this.apply(a);
    });
  }
}
