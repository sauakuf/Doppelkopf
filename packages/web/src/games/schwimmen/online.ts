/**
 * Schwimmen online für 2 bis 9: Wie bei Skat spielt der Gastgeber oder der Server, jeder bekommt nur seine Sicht.
 * Teilnehmer = Sitz. Freie Plätze übernehmen Computer. Sind alle Menschen ausgeschieden, wird die Partie gleich zu Ende
 * gerechnet. Ohne React (testbar mit eigener Uhr).
 */
import { computerMove } from '../../bot-client';
import { isSlowTable } from '../computer-move';
import { createRng } from '@doppelkopf/skat-engine';
import type { Look } from '../../net/protocol';
import type { HostRoom } from '../../net/room';
import type { PushKind } from '../../net/push-texts';
import { randomSeed } from '../../table-logic';
import type { RematchWishes } from '../rematch';
import { type TableExtras, withExtras } from '../table-extras';
import { type HostClock, REAL_CLOCK, type SavedTable, TableHost, savedReady, seatsOf, withHuman } from '../skat/host-core';
import { HIDDEN } from '../skat/skat-online';
import { type Action, type Match, applyAction, canRematch, isAlive, nextRound, rematchRound } from './engine';
import { botAction } from './bot';
import { type Setup, botDelay, botMove, fastForward, newMatch } from './table';

export interface OnlineMatch extends Match, TableExtras, RematchWishes {
  /** Menschen, für die gerade ein Computer zieht (bis sie zurück sind). */
  standIns: number[];
}
export type SavedSchwimmenCore = SavedTable<OnlineMatch>;

export const newOnlineMatch = (names: readonly string[], o: Setup & TableExtras, seed?: number): OnlineMatch => withExtras({ ...newMatch(names, o, seed), standIns: [] }, o);

/** Was Sitz `p` sehen darf: die eigene Hand, die Mitte und alles Öffentliche. Nach dem Aufdecken alle Hände. */
export function viewFor(m: OnlineMatch, p: number): OnlineMatch {
  const r = m.round;
  const hide = (cs: readonly unknown[]) => cs.map(() => HIDDEN);
  const hands = r.phase === 'finished' ? r.hands : r.hands.map((h, i) => (i === p ? h : hide(h)));
  return { ...m, seed: 0, round: { ...r, hands, extra: hide(r.extra), stock: hide(r.stock), deal: r.phase === 'finished' ? r.deal : undefined } };
}

/** Tischstand für einen Zuschauer: alle Hände offen (nie Stapel und zweites Päckchen), oder genau die Sicht eines Sitzes. */
export function watchView(m: OnlineMatch, look: Look): OnlineMatch {
  const v = viewFor(m, look === 'all' ? -1 : look);
  return look === 'all' ? { ...v, round: { ...v.round, hands: m.round.hands } } : v;
}

export class SchwimmenHostCore extends TableHost<OnlineMatch, Action> {
  constructor(room: HostRoom, table: OnlineMatch, clock: HostClock = REAL_CLOCK, ready: number[] = []) {
    super(room, table, clock, ready);
    this.changed();
  }

  /** Gespeicherten Tisch fortsetzen (nach einem Neustart des Servers). */
  static restore(room: HostRoom, saved: SavedSchwimmenCore, clock: HostClock = REAL_CLOCK): SchwimmenHostCore {
    if (!saved?.table?.round || !Array.isArray(saved.table.players)) throw new Error('Unbekannter Schwimmen-Stand');
    return new SchwimmenHostCore(room, saved.table, clock, savedReady(saved.ready));
  }

  act(p: number, a: Action): boolean {
    if (!a || typeof a !== 'object' || a.seat !== p || !this.table.players[p] || this.table.players[p]!.computer) return false;
    return this.apply(a);
  }

  /** Nach der Partie gibt es statt „weiterspielen“ eine Revanche über „weiter“. */
  more() {}

  protected awaitsReady(game: number): boolean {
    return this.table.round.phase === 'finished' && game === this.table.no;
  }

  /** Menschen, auf deren „weiter“ es ankommt: wer noch im Spiel ist; nach der Partie (oder ohne solche) alle. */
  protected players() {
    return this.table.players;
  }

  protected canRematch(): boolean {
    return canRematch(this.table);
  }

  /** Ausgeschiedene schauen nur zu. */
  protected override played(): number[] {
    return super.played().filter((p) => isAlive(this.table.players[p]!));
  }

  protected present(): number[] {
    const { players, winner } = this.table;
    const here = players.flatMap((pl, i) => (!pl.computer && this.room.isOnline(i) ? [i] : []));
    const playing = here.filter((i) => isAlive(players[i]!));
    return winner === null && playing.length ? playing : here;
  }

  protected withComputer(p: number, on: boolean): OnlineMatch {
    return { ...this.table, players: this.table.players.map((pl, i) => (i === p ? { ...pl, computer: on } : pl)) };
  }

  protected override seats() {
    return seatsOf(this.table.players, this.table.standIns);
  }

  protected override taken(p: number, name: string): OnlineMatch {
    return { ...this.table, players: withHuman(this.table.players, p, name) };
  }

  private apply(a: Action): boolean {
    try {
      this.set({ ...applyAction(this.table, a), standIns: this.table.standIns });
      return true;
    } catch {
      return false;
    }
  }

  changed() {
    if (this.room.dealt(this.table.round.phase === 'finished')) return;
    const m = this.table;
    if (m.round.phase === 'finished' && this.allReady()) {
      this.ready = [];
      const humanLeft = m.players.some((pl, i) => isAlive(pl) && (!pl.computer || m.standIns.includes(i)));
      const { rematch: _, ...rest } = m;
      const next = m.winner === null && !humanLeft ? fastForward(rest) : this.rematchAgreed() ? rematchRound(rest, randomSeed()) : nextRound(rest, randomSeed());
      return this.set(withExtras({ ...next, standIns: m.standIns }, m));
    }
    this.publish((p) => viewFor(m, p), this.attention(), () => this.schedule(), (look) => watchView(m, look));
  }

  /** Wer gerade gebraucht wird: am Zug, oder nach dem Spiel noch ohne „weiter“. */
  private attention(): Map<number, PushKind> {
    const { round, players, winner } = this.table;
    const out = new Map<number, PushKind>();
    if (round.phase === 'finished') {
      const playing = players.some((pl) => !pl.computer && isAlive(pl));
      players.forEach((pl, i) => !pl.computer && (winner !== null || !playing || isAlive(pl)) && !this.ready.includes(i) && out.set(i, 'ready'));
    } else if (round.turn !== null && !players[round.turn]!.computer) out.set(round.turn, 'turn');
    return out;
  }

  /** Jede Änderung am Tisch plant neu, der Wecker gilt also immer für den aktuellen Stand. */
  private schedule() {
    this.stop();
    const ms = botDelay(this.table);
    const { turn, log } = this.table.round;
    if (ms < 0) return this.onTimeout(turn, () => this.apply(botAction(this.table, turn!, 'mittel', createRng(this.table.seed + log.length * 7919))));
    if (isSlowTable('schwimmen', this.table)) return this.laterMove(computerMove('schwimmen', this.table), ms * this.tempo, (a) => this.apply(a));
    this.later(ms * this.tempo, () => {
      const a = botMove(this.table);
      if (a) this.apply(a);
    });
  }
}
