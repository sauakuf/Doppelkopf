/**
 * Rommé online für 2 bis 6 Teilnehmer: Menschen auf den ersten Plätzen, freie Plätze spielen Computer.
 * Wie bei Skat spielt der Gastgeber oder der Server, jeder bekommt nur seine Sicht (`rommeView`). Ohne React.
 */
import type { Look } from '../../net/protocol';
import type { HostRoom } from '../../net/room';
import { type HostClock, REAL_CLOCK, type SavedTable, SeatedHost, savedReady } from '../skat/host-core';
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
export class RommeHostCore extends SeatedHost<RommeTable['players'][number], RommeTable, RommeAction> {
  /** Gespeicherten Tisch fortsetzen (nach einem Neustart des Servers). */
  static restore(room: HostRoom, saved: SavedRommeCore, clock: HostClock = REAL_CLOCK): RommeHostCore {
    if (!saved?.table?.game || !Array.isArray(saved.table.players)) throw new Error('Unbekannter Rommé-Stand');
    return new RommeHostCore(room, saved.table, clock, savedReady(saved.ready));
  }

  protected over() {
    return this.table.game.winner !== null;
  }

  protected finished() {
    return rommeFinished(this.table);
  }

  protected no() {
    return this.table.history.length;
  }

  protected turn() {
    return this.table.game.turn;
  }

  protected canRematch() {
    return rommeCanRematch(this.table);
  }

  protected after(a: RommeAction) {
    return rommeAct(this.table, a);
  }

  protected next(rematch: boolean) {
    return rommeNextGame(this.table, rematch);
  }

  protected moreGames() {
    return ROMME_MORE_GAMES;
  }

  protected playOn(t: RommeTable, games: number) {
    return rommePlayOn(t, games);
  }

  protected view(p: number) {
    return rommeView(this.table, p);
  }

  protected watchView(look: Look) {
    return rommeWatchView(this.table, look);
  }

  /** Zeitlimit abgelaufen: Der Computer macht den Zug von `p` bis zum Ablegen fertig. */
  private playFor(p: number) {
    let t = this.table;
    while (t.game.turn === p) t = rommeAct(t, rommeBotMove(t.game, p, 'mittel', t.seed)!);
    this.set(t);
  }

  protected plan() {
    const ms = rommeDelay(this.table);
    if (ms < 0) return this.onTimeout(this.table.game.turn, () => this.playFor(this.table.game.turn!));
    this.later(ms * this.tempo, () => {
      const a = rommeComputerMove(this.table);
      if (a) this.set(rommeAct(this.table, a));
    });
  }
}
