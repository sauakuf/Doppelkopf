/**
 * Schwimmen online für 2 bis 9: Wie bei Skat spielt der Gastgeber oder der Server, jeder bekommt nur seine Sicht.
 * Teilnehmer = Sitz. Freie Plätze übernehmen Computer. Sind alle Menschen ausgeschieden, wird die Partie gleich zu Ende
 * gerechnet. Ohne React (testbar mit eigener Uhr).
 */
import type { Away } from '../away';
import { computerMove } from '../../bot-client';
import { createRng } from '@doppelkopf/skat-engine';
import type { Look } from '../../net/protocol';
import type { HostRoom } from '../../net/room';
import { randomSeed } from '../../table-logic';
import type { RematchWishes } from '../rematch';
import { type TableExtras, withExtras } from '../table-extras';
import { type HostClock, REAL_CLOCK, type SavedTable, SeatedHost, savedReady } from '../skat/host-core';
import { HIDDEN } from '../skat/skat-online';
import { type Action, type Match, applyAction, canRematch, isAlive, nextRound, rematchRound } from './engine';
import { botAction } from './bot';
import { SCHWIMMEN_COMPUTER, type Setup, botDelay, botMove, fastForward, newMatch } from './table';

export interface OnlineMatch extends Match, TableExtras, RematchWishes, Away {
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

export class SchwimmenHostCore extends SeatedHost<OnlineMatch['players'][number], OnlineMatch, Action> {
  /** Gespeicherten Tisch fortsetzen (nach einem Neustart des Servers). */
  static restore(room: HostRoom, saved: SavedSchwimmenCore, clock: HostClock = REAL_CLOCK): SchwimmenHostCore {
    if (!saved?.table?.round || !Array.isArray(saved.table.players)) throw new Error('Unbekannter Schwimmen-Stand');
    return new SchwimmenHostCore(room, saved.table, clock, savedReady(saved.ready));
  }

  protected over() {
    return this.table.round.phase === 'finished';
  }

  /** Nach der Partie gibt es statt „weiterspielen“ eine Revanche über „weiter“. */
  protected finished() {
    return false;
  }

  protected moreGames() {
    return [];
  }

  protected playOn(t: OnlineMatch) {
    return t;
  }

  protected no() {
    return this.table.no;
  }

  protected turn() {
    return this.table.round.turn;
  }

  protected canRematch() {
    return canRematch(this.table);
  }

  protected after(a: Action) {
    return { ...applyAction(this.table, a), standIns: this.table.standIns };
  }

  protected next(rematch: boolean) {
    const { rematch: _, ...m } = this.table;
    const humanLeft = m.players.some((pl, i) => isAlive(pl) && (!pl.computer || m.standIns.includes(i)));
    const next = m.winner === null && !humanLeft ? fastForward(m) : rematch ? rematchRound(m, randomSeed()) : nextRound(m, randomSeed());
    return withExtras({ ...next, standIns: m.standIns }, m);
  }

  protected view(p: number) {
    return viewFor(this.table, p);
  }

  protected watchView(look: Look) {
    return watchView(this.table, look);
  }

  /** Ausgeschiedene schauen nur zu. */
  protected override played(): number[] {
    return super.played().filter((p) => isAlive(this.table.players[p]!));
  }

  /** Menschen, auf deren „weiter“ es ankommt: wer noch im Spiel ist; nach der Partie (oder ohne solche) alle. */
  protected override present(): number[] {
    const { players, winner } = this.table;
    const here = super.present();
    const playing = here.filter((i) => isAlive(players[i]!));
    return winner === null && playing.length ? playing : here;
  }

  protected override asked(p: number) {
    const { players, winner } = this.table;
    return super.asked(p) && (winner !== null || isAlive(players[p]!) || !players.some((pl) => !pl.computer && isAlive(pl)));
  }

  protected plan() {
    const ms = botDelay(this.table);
    const { turn, log } = this.table.round;
    if (ms < 0) return this.onTimeout(turn, () => this.apply(botAction(this.table, turn!, 'mittel', createRng(this.table.seed + log.length * 7919))));
    if (SCHWIMMEN_COMPUTER.slow(this.table)) return this.laterMove(computerMove(SCHWIMMEN_COMPUTER, this.table), ms * this.tempo, (a) => this.apply(a));
    this.later(ms * this.tempo, () => {
      const a = botMove(this.table);
      if (a) this.apply(a);
    });
  }
}
