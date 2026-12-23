/**
 * Mau-Mau online für 2 bis 6 Teilnehmer: Menschen auf den ersten Plätzen, freie Plätze spielen Computer.
 * Wie bei Skat spielt der Gastgeber oder der Server, jeder bekommt nur seine Sicht (`mauView`). Ohne React.
 */
import { computerMove } from '../../bot-client';
import { isSlowTable } from '../computer-move';
import type { Look } from '../../net/protocol';
import type { HostRoom } from '../../net/room';
import type { PushKind } from '../../net/push-texts';
import { moreAgreedIn, voteMoreIn } from '../../more-rounds';
import { type HostClock, REAL_CLOCK, type SavedTable, TableHost, savedReady, seatsOf, withHuman } from '../skat/host-core';
import { type MauAction, type MauCard, type MauState } from './engine';
import { mauBotMove } from './bot';
import { type MauTable, MAU_MORE_GAMES, mauAct, mauCanRematch, mauComputerMove, mauDelay, mauFinished, mauNextGame, mauPlayOn } from './mau-table';

export type SavedMauCore = SavedTable<MauTable>;

/** Platzhalter für eine Karte, die der Empfänger nicht sehen darf. */
const HIDDEN: MauCard = { suit: 'karo', rank: '7' };
const hide = (cards: readonly MauCard[]) => cards.map(() => HIDDEN);

/** Wie gegeben wurde, sehen alle erst nach dem Spiel (zum Speichern des Blatts). */
const secretless = (g: MauState): MauState => (g.winner !== null ? g : { ...g, deal: undefined });

/** Was Teilnehmer `p` sieht: eigene Hand, Ablage und Kartenzahlen; nach dem Spiel alle Hände, nie den Stapel. */
export function mauView(t: MauTable, p: number): MauTable {
  const g = secretless(t.game);
  return { ...t, seed: 0, game: { ...g, seed: 0, stock: hide(g.stock), hands: g.hands.map((h, i) => (i === p || g.winner !== null ? h : hide(h))) } };
}

/** Tischstand für einen Zuschauer: alle Hände offen (nie der Stapel), oder genau die Sicht eines Teilnehmers. */
export function mauWatchView(t: MauTable, look: Look): MauTable {
  if (look !== 'all') return mauView(t, look);
  return { ...t, seed: 0, game: { ...secretless(t.game), seed: 0, stock: hide(t.game.stock) } };
}

/** Der Tisch beim Gastgeber oder am Server: nimmt Züge an, lässt Computer ziehen und verteilt den Stand. */
export class MauHostCore extends TableHost<MauTable, MauAction> {
  constructor(room: HostRoom, table: MauTable, clock: HostClock = REAL_CLOCK, ready: number[] = []) {
    super(room, table, clock, ready);
    this.changed();
  }

  /** Gespeicherten Tisch fortsetzen (nach einem Neustart des Servers). */
  static restore(room: HostRoom, saved: SavedMauCore, clock: HostClock = REAL_CLOCK): MauHostCore {
    if (!saved?.table?.game || !Array.isArray(saved.table.players)) throw new Error('Unbekannter Mau-Mau-Stand');
    return new MauHostCore(room, saved.table, clock, savedReady(saved.ready));
  }

  act(p: number, a: MauAction): boolean {
    const t = this.table;
    if (!a || typeof a !== 'object' || a.seat !== p || !t.players[p] || t.players[p]!.computer) return false;
    try {
      this.set(mauAct(t, a));
      return true;
    } catch {
      return false;
    }
  }

  more(p: number, games: number) {
    const { more } = voteMoreIn(this.moreSession(), p, games, MAU_MORE_GAMES);
    this.set({ ...this.table, more });
  }

  protected awaitsReady(game: number): boolean {
    return this.table.game.winner !== null && !mauFinished(this.table) && game === this.table.history.length;
  }

  protected players() {
    return this.table.players;
  }

  protected canRematch(): boolean {
    return mauCanRematch(this.table);
  }

  protected present(): number[] {
    return this.table.players.flatMap((pl, i) => (!pl.computer && this.room.isOnline(i) ? [i] : []));
  }

  protected withComputer(p: number, on: boolean): MauTable {
    return { ...this.table, players: this.table.players.map((pl, i) => (i === p ? { ...pl, computer: on } : pl)) };
  }

  protected override seats() {
    return seatsOf(this.table.players, this.table.standIns);
  }

  protected override taken(p: number, name: string): MauTable {
    return { ...this.table, players: withHuman(this.table.players, p, name) };
  }

  private moreSession() {
    return { finished: mauFinished(this.table), players: this.table.players, more: this.table.more };
  }

  changed() {
    if (this.room.dealt(this.table.game.winner !== null)) return;
    const t = this.table;
    if (t.game.winner !== null && !mauFinished(t) && this.allReady()) {
      this.ready = [];
      return this.set(mauNextGame(t, this.rematchAgreed()));
    }
    if (t.more && moreAgreedIn(this.moreSession(), this.present())) {
      const { more, ...rest } = t;
      return this.set(mauPlayOn(rest, more.rounds));
    }
    this.publish((p) => mauView(t, p), this.attention(), () => this.schedule(), (look) => mauWatchView(t, look));
  }

  /** Wer gerade gebraucht wird: am Zug, oder nach dem Spiel noch ohne „weiter“. */
  private attention(): Map<number, PushKind> {
    const t = this.table;
    const m = new Map<number, PushKind>();
    if (t.game.winner !== null) {
      if (!mauFinished(t)) t.players.forEach((pl, p) => !pl.computer && !this.ready.includes(p) && m.set(p, 'ready'));
    } else if (t.game.turn !== null && !t.players[t.game.turn]!.computer) m.set(t.game.turn, 'turn');
    return m;
  }

  /** Zeitlimit abgelaufen: Der Computer macht den ganzen Zug von `p` („Mau“ sagen, ziehen und legen gehören zusammen). */
  private playFor(p: number) {
    let t = this.table;
    for (let a = mauBotMove(t.game, p, 'mittel', t.seed); a; a = a.type === 'mau' || a.type === 'draw' ? mauBotMove(t.game, p, 'mittel', t.seed) : null) t = mauAct(t, a);
    this.set(t);
  }

  /** Jede Änderung plant neu, der Wecker gilt also immer für den aktuellen Stand. */
  private schedule() {
    this.stop();
    const ms = mauDelay(this.table);
    if (ms < 0) return this.onTimeout(this.table.game.turn, () => this.playFor(this.table.game.turn!));
    const apply = (a: MauAction) => this.set(mauAct(this.table, a));
    if (isSlowTable('maumau', this.table)) return this.laterMove(computerMove('maumau', this.table), ms * this.tempo, apply);
    this.later(ms * this.tempo, () => {
      const a = mauComputerMove(this.table);
      if (a) apply(a);
    });
  }
}
