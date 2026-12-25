/**
 * Rommé online für 2 bis 6 Teilnehmer: Menschen auf den ersten Plätzen, freie Plätze spielen Computer.
 * Wie bei Skat spielt der Gastgeber oder der Server, jeder bekommt nur seine Sicht (`rommeView`). Ohne React.
 */
import type { Look } from '../../net/protocol';
import type { HostRoom } from '../../net/room';
import type { PushKind } from '../../net/push-texts';
import { moreAgreedIn, voteMoreIn } from '../../more-rounds';
import { type HostClock, REAL_CLOCK, type SavedTable, TableHost, savedReady, seatsOf, withHuman } from '../skat/host-core';
import type { RommeAction, RommeState } from './engine';
import type { RCard } from './melds';
import { rommeBotMove } from './bot';
import { type RommeTable, ROMME_MORE_GAMES, rommeAct, rommeCanRematch, rommeComputerMove, rommeDelay, rommeFinished, rommeNextGame, rommePlayOn } from './romme-table';

export type SavedRommeCore = SavedTable<RommeTable>;

/** Platzhalter für eine Karte, die der Empfänger nicht sehen darf. */
const HIDDEN: RCard = { suit: 'joker', rank: '0' };
const hide = (cards: readonly RCard[]) => cards.map(() => HIDDEN);

/** Wie gegeben wurde, sehen alle erst nach dem Spiel (zum Speichern des Blatts). */
const secretless = (g: RommeState): RommeState => (g.winner !== null ? g : { ...g, deal: undefined });

/** Was Teilnehmer `p` sieht: eigene Hand, Ablage, Meldungen und Kartenzahlen; nach dem Spiel alle Hände, nie den Stapel. */
export function rommeView(t: RommeTable, p: number): RommeTable {
  const g = secretless(t.game);
  return { ...t, seed: 0, game: { ...g, seed: 0, stock: hide(g.stock), hands: g.hands.map((h, i) => (i === p || g.winner !== null ? h : hide(h))) } };
}

/** Tischstand für einen Zuschauer: alle Hände offen (nie der Stapel), oder genau die Sicht eines Teilnehmers. */
export function rommeWatchView(t: RommeTable, look: Look): RommeTable {
  if (look !== 'all') return rommeView(t, look);
  return { ...t, seed: 0, game: { ...secretless(t.game), seed: 0, stock: hide(t.game.stock) } };
}

/** Der Tisch beim Gastgeber oder am Server: nimmt Züge an, lässt Computer ziehen und verteilt den Stand. */
export class RommeHostCore extends TableHost<RommeTable, RommeAction> {
  constructor(room: HostRoom, table: RommeTable, clock: HostClock = REAL_CLOCK, ready: number[] = []) {
    super(room, table, clock, ready);
    this.changed();
  }

  /** Gespeicherten Tisch fortsetzen (nach einem Neustart des Servers). */
  static restore(room: HostRoom, saved: SavedRommeCore, clock: HostClock = REAL_CLOCK): RommeHostCore {
    if (!saved?.table?.game || !Array.isArray(saved.table.players)) throw new Error('Unbekannter Rommé-Stand');
    return new RommeHostCore(room, saved.table, clock, savedReady(saved.ready));
  }

  act(p: number, a: RommeAction): boolean {
    const t = this.table;
    if (!a || typeof a !== 'object' || a.seat !== p || !t.players[p] || t.players[p]!.computer) return false;
    try {
      this.set(rommeAct(t, a));
      return true;
    } catch {
      return false;
    }
  }

  more(p: number, games: number) {
    const { more } = voteMoreIn(this.moreSession(), p, games, ROMME_MORE_GAMES);
    this.set({ ...this.table, more });
  }

  protected awaitsReady(game: number): boolean {
    return this.table.game.winner !== null && !rommeFinished(this.table) && game === this.table.history.length;
  }

  protected players() {
    return this.table.players;
  }

  protected canRematch(): boolean {
    return rommeCanRematch(this.table);
  }

  protected present(): number[] {
    return this.table.players.flatMap((pl, i) => (!pl.computer && this.room.isOnline(i) ? [i] : []));
  }

  protected withComputer(p: number, on: boolean): RommeTable {
    return { ...this.table, players: this.table.players.map((pl, i) => (i === p ? { ...pl, computer: on } : pl)) };
  }

  protected override seats() {
    return seatsOf(this.table.players, this.table.standIns);
  }

  protected override taken(p: number, name: string): RommeTable {
    return { ...this.table, players: withHuman(this.table.players, p, name) };
  }

  private moreSession() {
    return { finished: rommeFinished(this.table), players: this.table.players, more: this.table.more };
  }

  changed() {
    if (this.room.dealt(this.table.game.winner !== null)) return;
    const t = this.table;
    if (t.game.winner !== null && !rommeFinished(t) && this.allReady()) {
      this.ready = [];
      return this.set(rommeNextGame(t, this.rematchAgreed()));
    }
    if (t.more && moreAgreedIn(this.moreSession(), this.present())) {
      const { more, ...rest } = t;
      return this.set(rommePlayOn(rest, more.rounds));
    }
    this.publish((p) => rommeView(t, p), this.attention(), () => this.schedule(), (look) => rommeWatchView(t, look));
  }

  /** Wer gerade gebraucht wird: am Zug, oder nach dem Spiel noch ohne „weiter“. */
  private attention(): Map<number, PushKind> {
    const t = this.table;
    const m = new Map<number, PushKind>();
    if (t.game.winner !== null) {
      if (!rommeFinished(t)) t.players.forEach((pl, p) => !pl.computer && !this.ready.includes(p) && m.set(p, 'ready'));
    } else if (t.game.turn !== null && !t.players[t.game.turn]!.computer) m.set(t.game.turn, 'turn');
    return m;
  }

  /** Zeitlimit abgelaufen: Der Computer macht den Zug von `p` bis zum Ablegen fertig. */
  private playFor(p: number) {
    let t = this.table;
    while (t.game.turn === p) t = rommeAct(t, rommeBotMove(t.game, p, 'mittel', t.seed)!);
    this.set(t);
  }

  /** Jede Änderung plant neu, der Wecker gilt also immer für den aktuellen Stand. */
  private schedule() {
    this.stop();
    const ms = rommeDelay(this.table);
    if (ms < 0) return this.onTimeout(this.table.game.turn, () => this.playFor(this.table.game.turn!));
    this.later(ms * this.tempo, () => {
      const a = rommeComputerMove(this.table);
      if (a) this.set(rommeAct(this.table, a));
    });
  }
}
