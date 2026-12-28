/**
 * „Stiche ansagen“ online: 1 bis 6 Menschen, freie Plätze füllen Computer. Der Gastgeber oder der Server spielt,
 * jeder bekommt nur seine Sicht. Wer die Verbindung verliert, wird nach einer Abstimmung vom Computer vertreten.
 * Ohne React (testbar mit eigener Uhr).
 */
import { computerMove } from '../../bot-client';
import { type Action, type Card, botAction, canRematch, createRng, dealOf, matchFinished, applyAction, createGame } from '@doppelkopf/stiche-engine';
import type { Look } from '../../net/protocol';
import type { HostRoom } from '../../net/room';
import { hasActed, rewindTo } from '../../net/take-over';
import { LAST_CARD_MS } from '../../table-logic';
import { type HostClock, REAL_CLOCK, type SavedTable, SeatedHost, savedReady, seatsOf, withHuman } from '../skat/host-core';
import { ST_COMPUTER, MORE_GAMES, type StTable, stAct, stBotMove, stDelay, stLastCard, stNextGame, stPlayOn } from './st-table';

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

export class StHostCore extends SeatedHost<StTable['players'][number], StTable, Action> {
  /** Gespeicherten Tisch fortsetzen (nach einem Neustart des Servers). */
  static restore(room: HostRoom, saved: SavedStCore, clock: HostClock = REAL_CLOCK): StHostCore {
    if (!saved?.table?.game || !Array.isArray(saved.table.players)) throw new Error('Unbekannter Stand von „Stiche ansagen“');
    return new StHostCore(room, saved.table, clock, savedReady(saved.ready));
  }

  protected over() {
    return this.table.game.phase === 'finished';
  }

  protected finished() {
    return matchFinished(this.table);
  }

  protected no() {
    return this.table.history.length;
  }

  protected turn() {
    return this.table.game.turn;
  }

  protected canRematch() {
    return canRematch(this.table);
  }

  protected after(a: Action) {
    return stAct(this.table, a);
  }

  protected next(rematch: boolean) {
    return stNextGame(this.table, rematch);
  }

  protected moreGames() {
    return MORE_GAMES;
  }

  protected playOn(t: StTable, games: number) {
    return stPlayOn(t, games);
  }

  protected view(p: number) {
    return stViewFor(this.table, p);
  }

  protected watchView(look: Look) {
    return stWatchView(this.table, look);
  }

  /** Auch wer gerade vertreten wird, soll wissen, dass es weitergeht. */
  protected override asked(p: number) {
    return super.asked(p) || this.table.standIns.includes(p);
  }

  /** Bis wohin das Ansagen zurückgeht, wenn jetzt jemand Platz `p` übernimmt. */
  private rewind(p: number): number | null {
    const { game: g, players } = this.table;
    return g.phase === 'finished' ? null : rewindTo(g.actions, p, (s) => !players[s]!.computer, ['bid']);
  }

  protected override seats() {
    return seatsOf(this.table.players, this.table.standIns, (p) => this.rewind(p) !== null);
  }

  protected override begun(t: StTable, p: number) {
    return hasActed(t.game.actions, p);
  }

  protected override taken(p: number, name: string): StTable {
    const t = this.table;
    const { game: g } = t;
    const back = this.rewind(p);
    // Die Karten kommen aus dem Spiel selbst: Bei einer Revanche ergeben sie sich nicht aus dem Zufall des Tisches.
    const start = () => createGame({ players: t.players.length, cards: g.cards, dealer: g.dealer, rules: g.rules, seed: t.seed, deal: dealOf(g) });
    return { ...t, players: withHuman(t.players, p, name), ...(back === null ? {} : { game: g.actions.slice(0, back).reduce(applyAction, start()) }) };
  }

  protected plan() {
    const t = this.table;
    if (ST_COMPUTER.slow(t)) return this.laterMove(computerMove(ST_COMPUTER, t), stDelay(t.game) * this.tempo, (a) => this.set(stAct(this.table, a)));
    const bot = stBotMove(t);
    // Zieht kein Computer, wird nach kurzer Wartezeit die letzte Karte eines Menschen von selbst gelegt.
    const move = bot ?? stLastCard(t);
    if (move) return this.later(bot ? stDelay(t.game) * this.tempo : LAST_CARD_MS, () => this.set(stAct(this.table, move)));
    this.onTimeout(t.game.turn, () => this.set(stAct(t, botAction(t.game, t.game.turn!, 'mittel', createRng(t.seed + t.game.actions.length * 7919))!)));
  }
}
