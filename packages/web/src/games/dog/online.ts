/**
 * Dog online für 2 bis 6: Der Gastgeber oder der Server spielt, jeder bekommt nur seine Sicht. Anders als bei den anderen
 * Spielen ist Teilnehmer nicht gleich Platz: Mit Partner sitzt man sich gegenüber, und wer mit wem spielt, ist wählbar.
 * `place` sagt je Teilnehmer, auf welchem Platz er sitzt. Ohne React (testbar mit eigener Uhr).
 */
import { createRng } from '@doppelkopf/skat-engine';
import { randomBotNames } from '../../bot-names';
import type { Look } from '../../net/protocol';
import type { PushKind } from '../../net/push-texts';
import type { HostRoom } from '../../net/room';
import { randomSeed } from '../../table-logic';
import { newPartyId } from '../party-stats';
import type { RematchWishes } from '../rematch';
import { type HostClock, REAL_CLOCK, type SavedTable, TableHost, savedReady, seatsOf, withHuman } from '../skat/host-core';
import { type TableExtras, withExtras } from '../table-extras';
import { botAction } from './bot';
import { type Action, type DogState, HIDDEN, type Player, applyAction, createGame, isTeamGame } from './engine';
import { type Setup, again, botDelay, botMove, botSeat, sanitizeSetup } from './table';

/** Der Partner des Gastgebers ist ein Computer. */
export const BOT_MATE = -1;

export interface OnlineSetup extends Setup {
  /** Teilnehmer, mit dem der erste zusammenspielt (`BOT_MATE`: ein Computer). */
  mate: number;
}
export interface OnlineDog extends DogState, TableExtras, RematchWishes {
  /** Menschen, für die gerade ein Computer zieht (bis sie zurück sind). */
  standIns: number[];
  /** Je Teilnehmer sein Platz am Brett. */
  place: number[];
  /** Nummer der Partie an diesem Tisch, ab 1. */
  no: number;
}
export type SavedDogCore = SavedTable<OnlineDog>;

/** Aus der Startnachricht oder den Hausregeln eines Stammtischs. */
export function onlineSetup(m: { seats?: unknown; level?: unknown; rules?: unknown }): OnlineSetup {
  const r = (m.rules && typeof m.rules === 'object' ? m.rules : {}) as { teams?: unknown; mate?: unknown };
  return { ...sanitizeSetup({ seats: m.seats, level: m.level, teams: r.teams }), mate: Number.isInteger(r.mate) ? Math.max(BOT_MATE, r.mate as number) : 1 };
}

/** Teilnehmer, mit dem der erste wirklich zusammenspielt; die Wahl kann nicht mehr passen, wenn jemand gegangen ist. */
export const mateOf = (mate: number, humans: number, seats: number): number => (mate >= 1 && mate < humans ? mate : seats > humans && (mate === BOT_MATE || humans < 2) ? humans : 1);

/** Sitzordnung: Der erste Teilnehmer und sein Partner sitzen sich gegenüber, die übrigen bilden der Reihe nach Paare. */
export function placesFor(seats: number, humans: number, teams: boolean, mate: number): number[] {
  if (!teams || !isTeamGame(seats)) return Array.from({ length: seats }, (_, i) => i);
  const half = seats / 2;
  const partner = mateOf(mate, humans, seats);
  const free = Array.from({ length: half - 1 }, (_, i) => [i + 1, i + 1 + half]).flat();
  return Array.from({ length: seats }, (_, p) => (p === 0 ? 0 : p === partner ? half : free.shift()!));
}

export function newOnlineDog(names: readonly string[], o: OnlineSetup & TableExtras, seed = randomSeed()): OnlineDog {
  const seats = Math.max(o.seats, names.length);
  const place = placesFor(seats, names.length, o.teams, o.mate);
  const all = [...names, ...randomBotNames(seats - names.length, names, createRng(seed + 1))];
  const players: Player[] = [];
  all.forEach((name, p) => (players[place[p]!] = { name, computer: p >= names.length, level: o.level }));
  return withExtras({ ...createGame(players, o, seed), id: newPartyId(), standIns: [], place, no: 1 }, o);
}

/** Die Spieler in der Reihenfolge der Teilnehmer. */
export const participants = (t: OnlineDog): Player[] => t.place.map((seat) => t.players[seat]!);
/** Platz eines Teilnehmers (-1: Zuschauer). */
export const seatOf = (t: OnlineDog, p: number): number => t.place[p] ?? -1;

/** Was Teilnehmer `p` sehen darf: die eigene Hand und alles Offene, vom Rest nur, wie viele Karten es sind. */
export function viewFor(t: OnlineDog, p: number): OnlineDog {
  const me = seatOf(t, p);
  return {
    ...t,
    seed: 0,
    hands: t.hands.map((h, seat) => (seat === me ? h : h.map(() => HIDDEN))),
    stock: t.stock.map(() => HIDDEN),
    gives: t.gives.map((c, seat) => (seat === me || c === null ? c : HIDDEN)),
  };
}

/** Tischstand für einen Zuschauer: alle Hände offen (nie der Stapel), oder genau die Sicht eines Teilnehmers. */
export const watchView = (t: OnlineDog, look: Look): OnlineDog => (look === 'all' ? { ...viewFor(t, -1), hands: t.hands } : viewFor(t, look));

/** Welches Geben gerade läuft, über alle Partien. */
const dealOf = (t: OnlineDog): string => `${t.no}/${t.round}`;

export class DogHostCore extends TableHost<OnlineDog, Action> {
  /** Das Geben, das der Raum schon kennt. */
  private deal = dealOf(this.table);

  constructor(room: HostRoom, table: OnlineDog, clock: HostClock = REAL_CLOCK, ready: number[] = []) {
    super(room, table, clock, ready);
    this.changed();
  }

  /** Gespeicherten Tisch fortsetzen (nach einem Neustart des Servers). */
  static restore(room: HostRoom, saved: SavedDogCore, clock: HostClock = REAL_CLOCK): DogHostCore {
    if (!Array.isArray(saved?.table?.pawns) || !Array.isArray(saved.table.players) || !Array.isArray(saved.table.place)) throw new Error('Unbekannter Dog-Stand');
    return new DogHostCore(room, saved.table, clock, savedReady(saved.ready));
  }

  act(p: number, a: Action): boolean {
    if (!a || typeof a !== 'object' || a.seat !== this.table.place[p] || this.table.players[a.seat]!.computer) return false;
    return this.apply(a);
  }

  /** Nach der Partie geht es mit „weiter“ in die nächste. */
  more() {}

  protected awaitsReady(game: number): boolean {
    return this.table.phase === 'finished' && game === this.table.no;
  }

  protected players() {
    return participants(this.table);
  }

  /** Dieselben Karten noch einmal gibt es bei Dog nicht, „weiter“ ist schon die nächste Partie. */
  protected canRematch(): boolean {
    return false;
  }

  protected present(): number[] {
    return this.players().flatMap((pl, p) => (!pl.computer && this.room.isOnline(p) ? [p] : []));
  }

  protected withComputer(p: number, on: boolean): OnlineDog {
    const seat = this.table.place[p];
    return { ...this.table, players: this.table.players.map((pl, i) => (i === seat ? { ...pl, computer: on } : pl)) };
  }

  protected override seats() {
    return seatsOf(this.players(), this.table.standIns);
  }

  protected override taken(p: number, name: string): OnlineDog {
    return { ...this.table, players: withHuman(this.table.players, seatOf(this.table, p), name) };
  }

  private apply(a: Action): boolean {
    try {
      this.set({ ...this.table, ...applyAction(this.table, a) });
      return true;
    } catch {
      return false;
    }
  }

  changed() {
    // Eine Partie dauert lange: Wer auf einen Platz wartet, steigt schon ein, wenn mitten darin neu gegeben wird.
    if (this.deal !== dealOf(this.table)) {
      this.deal = dealOf(this.table);
      this.room.dealt(true);
    }
    if (this.room.dealt(this.table.phase === 'finished')) return;
    const t = this.table;
    if (t.phase === 'finished' && this.allReady()) {
      this.ready = [];
      return this.set(withExtras({ ...again(t), standIns: t.standIns, place: t.place, no: t.no + 1 }, t));
    }
    this.publish((p) => viewFor(t, p), this.attention(), () => this.schedule(), (look) => watchView(t, look));
  }

  /** Teilnehmer, die noch eine Karte weitergeben müssen oder am Zug sind. */
  private wanted(): number[] {
    const { phase, gives, turn, place } = this.table;
    if (phase === 'finished') return [];
    return this.players().flatMap((pl, p) => (!pl.computer && (phase === 'give' ? gives[place[p]!] === null : place[p] === turn) ? [p] : []));
  }

  /** Wer gerade gebraucht wird: beim Weitergeben oder am Zug, oder nach der Partie noch ohne „weiter“. */
  private attention(): Map<number, PushKind> {
    if (this.table.phase !== 'finished') return new Map(this.wanted().map((p) => [p, 'turn']));
    return new Map(this.players().flatMap((pl, p): [number, PushKind][] => (pl.computer || this.ready.includes(p) ? [] : [[p, 'ready']])));
  }

  /** Jede Änderung am Tisch plant neu, der Wecker gilt also immer für den aktuellen Stand. */
  private schedule() {
    this.stop();
    if (botSeat(this.table) === null) {
      // Weitergegeben wird gleichzeitig: Nach dem Zeitlimit reihum für alle, die noch fehlen.
      const p = this.wanted()[0] ?? null;
      return this.onTimeout(p, () => {
        const t = this.table;
        this.apply(botAction(t, seatOf(t, p!), 'mittel', createRng(t.seed + t.step * 7919))!);
      });
    }
    this.later(botDelay(this.table) * this.tempo, () => {
      const a = botMove(this.table);
      if (a) this.apply(a);
    });
  }
}
