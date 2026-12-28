/**
 * Schafkopf online für ein bis vier Menschen, freie Plätze übernehmen Computer. Wie bei Skat spielt der Gastgeber oder der
 * Server, jeder bekommt nur seine Sicht. Ohne React (testbar mit eigener Uhr).
 */
import { type GameAction, type RuleSet, type SchafkopfLevel, applyAction, createGame } from '@doppelkopf/schafkopf-engine';
import { computeSchafkopfMove } from '../../bot-client';
import type { Look } from '../../net/protocol';
import type { HostRoom } from '../../net/room';
import { hasActed, rewindTo } from '../../net/take-over';
import type { PushKind } from '../../net/push-texts';
import { moreAgreedIn, voteMoreIn } from '../../more-rounds';
import { LAST_CARD_MS } from '../../table-logic';
import type { Away } from '../away';
import { fresh } from '../rematch';
import { type TableExtras, withExtras } from '../table-extras';
import { type HostClock, REAL_CLOCK, type SavedTable, TableHost, savedReady, seatsOf, withHuman } from '../skat/host-core';
import { HIDDEN } from '../skat/skat-online';
import { type SchafkopfTable, act, botDelay, botJob, canRematch, isSlowJob, lastCard, newTable, nextGame, playOn, runBotJob } from './table';

export const SCHAFKOPF_PLAYERS = 4;

export interface OnlineSchafkopfTable extends SchafkopfTable, TableExtras, Away {
  /** Menschen, für die gerade ein Computer zieht (bis sie zurück sind). */
  standIns: number[];
}

export type SavedSchafkopfCore = SavedTable<OnlineSchafkopfTable>;

export function newOnlineTable(names: readonly string[], o: { rules: RuleSet; rounds: number; level: SchafkopfLevel } & TableExtras, dealer?: number): OnlineSchafkopfTable {
  return withExtras({ ...newTable(names.slice(0, SCHAFKOPF_PLAYERS), { rules: o.rules, rounds: o.rounds, levels: [o.level] }, dealer), standIns: [] }, o);
}

/**
 * Was Teilnehmer `p` sehen darf: eigene Karten, gespielte Karten und Ansagen. Fremde Hände sind Platzhalter, bis das Spiel
 * beendet ist; damit bleibt auch geheim, wer das gerufene Ass hat.
 */
export function schafkopfView(t: OnlineSchafkopfTable, p: number): OnlineSchafkopfTable {
  const g = t.game;
  if (g.phase === 'finished') return { ...t, seed: 0 };
  return { ...t, seed: 0, game: { ...g, initialHands: g.initialHands.map((h, s) => (s === p ? h : [])), hands: g.hands.map((h, s) => (s === p ? h : h.map(() => HIDDEN))) } };
}

/** Tischstand für einen Zuschauer: alle Hände offen, oder genau die Sicht eines Teilnehmers. */
export const schafkopfWatchView = (t: OnlineSchafkopfTable, look: Look): OnlineSchafkopfTable => (look === 'all' ? { ...t, seed: 0 } : schafkopfView(t, look));

/** Der Tisch beim Gastgeber oder am Server: nimmt Züge an, lässt die Computer ziehen und verteilt den Stand. */
export class SchafkopfHostCore extends TableHost<OnlineSchafkopfTable, GameAction> {
  /** Zählt bei jedem Anhalten hoch: Ein Zug, der noch gerechnet wurde, gilt dann nicht mehr. */
  private run = 0;

  constructor(room: HostRoom, table: OnlineSchafkopfTable, clock: HostClock = REAL_CLOCK, ready: number[] = []) {
    super(room, table, clock, ready);
    this.changed();
  }

  /** Gespeicherten Tisch fortsetzen (nach einem Neustart des Servers). */
  static restore(room: HostRoom, saved: SavedSchafkopfCore, clock: HostClock = REAL_CLOCK): SchafkopfHostCore {
    if (!saved?.table?.game || !saved.table.session) throw new Error('Unbekannter Schafkopf-Stand');
    return new SchafkopfHostCore(room, { ...saved.table, standIns: saved.table.standIns ?? [] }, clock, savedReady(saved.ready));
  }

  act(p: number, a: GameAction): boolean {
    if (!a || typeof a !== 'object' || a.seat !== p || !this.table.session.players[p] || this.table.session.players[p]!.computer) return false;
    return this.apply(a);
  }

  more(p: number, rounds: number) {
    this.set({ ...this.table, session: voteMoreIn(this.table.session, p, rounds) });
  }

  protected awaitsReady(game: number): boolean {
    const t = this.table;
    return t.game.phase === 'finished' && !t.session.finished && game === t.session.games.length;
  }

  protected players() {
    return this.table.session.players;
  }

  protected canRematch(): boolean {
    return canRematch(this.table);
  }

  protected withComputer(p: number, on: boolean): OnlineSchafkopfTable {
    const { session } = this.table;
    return { ...this.table, session: { ...session, players: session.players.map((pl, i) => (i === p ? { ...pl, computer: on } : pl)) } };
  }

  /** Bis wohin das Ansagen zurückgeht, wenn jetzt jemand Platz `p` übernimmt. */
  private rewind(p: number): number | null {
    const { game: g, session } = this.table;
    return g.phase === 'finished' ? null : rewindTo(g.actions, p, (s) => !session.players[s]!.computer, ['pass', 'declare']);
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

  protected override begun(t: OnlineSchafkopfTable, p: number) {
    return hasActed(t.game.actions, p);
  }

  protected taken(p: number, name: string): OnlineSchafkopfTable {
    const { session, game: g } = this.table;
    const back = this.rewind(p);
    return {
      ...this.table,
      session: { ...session, players: withHuman(session.players, p, name) },
      ...(back === null ? {} : { game: g.actions.slice(0, back).reduce(applyAction, createGame(g.config, g.initialHands)) }),
    };
  }

  override stop() {
    this.run++;
    super.stop();
  }

  private apply(a: GameAction): boolean {
    let next: SchafkopfTable;
    try {
      next = act(this.table, a);
    } catch {
      return false;
    }
    this.set({ ...this.table, ...next });
    return true;
  }

  changed() {
    if (this.room.dealt(this.table.game.phase === 'finished')) return;
    const t = this.table;
    if (t.game.phase === 'finished' && !t.session.finished && this.allReady()) {
      this.ready = [];
      return this.set({ ...fresh(t), ...nextGame(t, this.rematchAgreed()) });
    }
    if (t.session.more && moreAgreedIn(t.session, this.present())) {
      this.ready = [];
      return this.set(playOn(t, t.session.more.rounds));
    }
    this.publish((p) => schafkopfView(t, p), this.attention(), () => this.schedule(), (look) => schafkopfWatchView(t, look));
  }

  /** Wer gerade gebraucht wird: am Zug, oder nach dem Spiel noch ohne „weiter“. */
  private attention(): Map<number, PushKind> {
    const { game: g, session, standIns } = this.table;
    const m = new Map<number, PushKind>();
    if (g.phase !== 'finished') {
      if (g.turn !== null && !session.players[g.turn]!.computer) m.set(g.turn, 'turn');
    } else if (!session.finished) session.players.forEach((pl, p) => (!pl.computer || standIns.includes(p)) && !this.ready.includes(p) && m.set(p, 'ready'));
    return m;
  }

  private schedule() {
    this.stop();
    const t = this.table;
    const job = botJob(t);
    if (!job) {
      const own = lastCard(t);
      if (own) return this.later(LAST_CARD_MS, () => this.apply(own));
      const g = t.game;
      this.onTimeout(g.turn, () => {
        // Kontra und Re sagt der Computer nicht im Namen eines anderen.
        const a = runBotJob({ game: { ...g, config: { ...g.config, rules: { ...g.config.rules, kontra: false } } }, seat: g.turn!, level: 'mittel', seed: t.seed + g.actions.length * 7919 });
        if (a) this.apply(a);
      });
      return;
    }
    const ms = botDelay(t.game) * this.tempo;
    if (!isSlowJob(job)) {
      const a = runBotJob(job);
      if (a) this.later(ms, () => this.apply(a));
      return;
    }
    // Die stärkste Stufe rechnet im Hintergrund, solange die Pause läuft.
    const until = Date.now() + ms;
    const run = this.run;
    void computeSchafkopfMove(job).then((a) => {
      if (a && this.run === run) this.later(Math.max(0, until - Date.now()), () => this.apply(a));
    });
  }
}
