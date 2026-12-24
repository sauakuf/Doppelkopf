/**
 * „Stiche ansagen“ online: 1 bis 6 Menschen, freie Plätze füllen Computer. Der Gastgeber oder der Server spielt,
 * jeder bekommt nur seine Sicht. Wer die Verbindung verliert, wird nach einer Abstimmung vom Computer vertreten.
 * Ohne React (testbar mit eigener Uhr).
 */
import { computerMove } from '../../bot-client';
import { isSlowTable } from '../computer-move';
import { type Action, type Card, botAction, canRematch, createRng, dealOf, matchFinished, applyAction, createGame } from '@doppelkopf/stiche-engine';
import { moreAgreedIn, voteMoreIn } from '../../more-rounds';
import type { Look } from '../../net/protocol';
import type { PushKind } from '../../net/push-texts';
import type { HostRoom } from '../../net/room';
import { rewindTo } from '../../net/take-over';
import { LAST_CARD_MS } from '../../table-logic';
import { type HostClock, REAL_CLOCK, type SavedTable, TableHost, savedReady, seatsOf, withHuman } from '../skat/host-core';
import { MORE_GAMES, type StTable, stAct, stBotMove, stDelay, stLastCard, stNextGame, stPlayOn } from './st-table';

/** Gespeicherter Tisch am Server. */
export type SavedStCore = SavedTable<StTable>;

/** Platzhalter für Karten, die man nicht sehen darf. Sagt nichts über die echte Karte. */
export const HIDDEN: Card = { suit: 'karo', rank: '2' };

/** Was Spieler `p` sehen darf: alles Offene und die eigene Hand. */
export function stViewFor(t: StTable, p: number): StTable {
  return { ...t, seed: 0, game: { ...t.game, hands: t.game.hands.map((h, s) => (s === p ? h : h.map(() => HIDDEN))) } };
}

/** Tischstand für einen Zuschauer: alle Hände offen, oder genau die Sicht eines Spielers. */
export const stWatchView = (t: StTable, look: Look): StTable => (look === 'all' ? { ...t, seed: 0 } : stViewFor(t, look));

export class StHostCore extends TableHost<StTable, Action> {
  constructor(room: HostRoom, table: StTable, clock: HostClock = REAL_CLOCK, ready: number[] = []) {
    super(room, table, clock, ready);
    this.changed();
  }

  /** Gespeicherten Tisch fortsetzen (nach einem Neustart des Servers). */
  static restore(room: HostRoom, saved: SavedStCore, clock: HostClock = REAL_CLOCK): StHostCore {
    if (!saved?.table?.game || !Array.isArray(saved.table.players)) throw new Error('Unbekannter Stand von „Stiche ansagen“');
    return new StHostCore(room, saved.table, clock, savedReady(saved.ready));
  }

  act(p: number, a: Action): boolean {
    if (!a || typeof a !== 'object' || a.seat !== p || !this.table.players[p] || this.table.players[p]!.computer) return false;
    try {
      this.set(stAct(this.table, a));
      return true;
    } catch {
      return false;
    }
  }

  more(p: number, games: number) {
    const { more } = voteMoreIn(this.moreSession(), p, games, MORE_GAMES);
    this.set({ ...this.table, more });
  }

  protected awaitsReady(game: number): boolean {
    return this.table.game.phase === 'finished' && !matchFinished(this.table) && game === this.table.history.length;
  }

  protected players() {
    return this.table.players;
  }

  protected canRematch(): boolean {
    return canRematch(this.table);
  }

  protected present(): number[] {
    return this.table.players.flatMap((pl, i) => (!pl.computer && this.room.isOnline(i) ? [i] : []));
  }

  protected withComputer(p: number, on: boolean): StTable {
    return { ...this.table, players: this.table.players.map((pl, i) => (i === p ? { ...pl, computer: on } : pl)) };
  }

  /** Bis wohin das Ansagen zurückgeht, wenn jetzt jemand Platz `p` übernimmt. */
  private rewind(p: number): number | null {
    const { game: g, players } = this.table;
    return g.phase === 'finished' ? null : rewindTo(g.actions, p, (s) => !players[s]!.computer, ['bid']);
  }

  protected override seats() {
    return seatsOf(this.table.players, this.table.standIns, (p) => this.rewind(p) !== null);
  }

  protected override taken(p: number, name: string): StTable {
    const t = this.table;
    const { game: g } = t;
    const back = this.rewind(p);
    // Die Karten kommen aus dem Spiel selbst: Bei einer Revanche ergeben sie sich nicht aus dem Zufall des Tisches.
    const start = () => createGame({ players: t.players.length, cards: g.cards, dealer: g.dealer, rules: g.rules, seed: t.seed, deal: dealOf(g) });
    return { ...t, players: withHuman(t.players, p, name), ...(back === null ? {} : { game: g.actions.slice(0, back).reduce(applyAction, start()) }) };
  }

  private moreSession() {
    return { finished: matchFinished(this.table), players: this.table.players, more: this.table.more };
  }

  changed() {
    if (this.room.dealt(this.table.game.phase === 'finished')) return;
    const t = this.table;
    if (this.awaitsReady(t.history.length) && this.allReady()) {
      this.ready = [];
      return this.set(stNextGame(t, this.rematchAgreed()));
    }
    if (t.more && moreAgreedIn(this.moreSession(), this.present())) {
      const { more, ...rest } = t;
      return this.set(stPlayOn(rest, more.rounds));
    }
    this.publish((p) => stViewFor(t, p), this.attention(), () => this.schedule(), (look) => stWatchView(t, look));
  }

  /** Wer gerade gebraucht wird: am Zug, oder nach dem Spiel noch ohne „weiter“. */
  private attention(): Map<number, PushKind> {
    const t = this.table;
    const m = new Map<number, PushKind>();
    if (this.awaitsReady(t.history.length)) t.players.forEach((pl, p) => (!pl.computer || t.standIns.includes(p)) && !this.ready.includes(p) && m.set(p, 'ready'));
    else if (t.game.turn !== null && !t.players[t.game.turn]!.computer) m.set(t.game.turn, 'turn');
    return m;
  }

  /** Jede Änderung am Tisch plant neu, der Wecker gilt also immer für den aktuellen Stand. */
  private schedule() {
    this.stop();
    const t = this.table;
    if (isSlowTable('stiche', t)) return this.laterMove(computerMove('stiche', t), stDelay(t.game) * this.tempo, (a) => this.set(stAct(this.table, a)));
    const bot = stBotMove(t);
    // Zieht kein Computer, wird nach kurzer Wartezeit die letzte Karte eines Menschen von selbst gelegt.
    const move = bot ?? stLastCard(t);
    if (move) return this.later(bot ? stDelay(t.game) * this.tempo : LAST_CARD_MS, () => this.set(stAct(this.table, move)));
    this.onTimeout(t.game.turn, () => this.set(stAct(t, botAction(t.game, t.game.turn!, 'mittel', createRng(t.seed + t.game.actions.length * 7919))!)));
  }
}
