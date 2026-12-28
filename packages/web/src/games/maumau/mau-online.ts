/**
 * Mau-Mau online für 2 bis 6 Teilnehmer: Menschen auf den ersten Plätzen, freie Plätze spielen Computer.
 * Wie bei Skat spielt der Gastgeber oder der Server, jeder bekommt nur seine Sicht (`mauView`). Ohne React.
 */
import { computerMove } from '../../bot-client';
import type { Look } from '../../net/protocol';
import type { HostRoom } from '../../net/room';
import { type HostClock, REAL_CLOCK, type SavedTable, SeatedHost, savedReady } from '../skat/host-core';
import { type MauAction, type MauCard, type MauState } from './engine';
import { mauBotMove } from './bot';
import { MAU_COMPUTER, type MauTable, MAU_MORE_GAMES, mauAct, mauCanRematch, mauComputerMove, mauDelay, mauFinished, mauNextGame, mauPlayOn } from './mau-table';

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
export class MauHostCore extends SeatedHost<MauTable['players'][number], MauTable, MauAction> {
  /** Gespeicherten Tisch fortsetzen (nach einem Neustart des Servers). */
  static restore(room: HostRoom, saved: SavedMauCore, clock: HostClock = REAL_CLOCK): MauHostCore {
    if (!saved?.table?.game || !Array.isArray(saved.table.players)) throw new Error('Unbekannter Mau-Mau-Stand');
    return new MauHostCore(room, saved.table, clock, savedReady(saved.ready));
  }

  protected over() {
    return this.table.game.winner !== null;
  }

  protected finished() {
    return mauFinished(this.table);
  }

  protected no() {
    return this.table.history.length;
  }

  protected turn() {
    return this.table.game.turn;
  }

  protected canRematch() {
    return mauCanRematch(this.table);
  }

  protected after(a: MauAction) {
    return mauAct(this.table, a);
  }

  protected next(rematch: boolean) {
    return mauNextGame(this.table, rematch);
  }

  protected moreGames() {
    return MAU_MORE_GAMES;
  }

  protected playOn(t: MauTable, games: number) {
    return mauPlayOn(t, games);
  }

  protected view(p: number) {
    return mauView(this.table, p);
  }

  protected watchView(look: Look) {
    return mauWatchView(this.table, look);
  }

  /** Zeitlimit abgelaufen: Der Computer macht den ganzen Zug von `p` („Mau“ sagen, ziehen und legen gehören zusammen). */
  private playFor(p: number) {
    let t = this.table;
    for (let a = mauBotMove(t.game, p, 'mittel', t.seed); a; a = a.type === 'mau' || a.type === 'draw' ? mauBotMove(t.game, p, 'mittel', t.seed) : null) t = mauAct(t, a);
    this.set(t);
  }

  protected plan() {
    const ms = mauDelay(this.table);
    if (ms < 0) return this.onTimeout(this.table.game.turn, () => this.playFor(this.table.game.turn!));
    const apply = (a: MauAction) => this.set(mauAct(this.table, a));
    if (MAU_COMPUTER.slow(this.table)) return this.laterMove(computerMove(MAU_COMPUTER, this.table), ms * this.tempo, apply);
    this.later(ms * this.tempo, () => {
      const a = mauComputerMove(this.table);
      if (a) apply(a);
    });
  }
}
