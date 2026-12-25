/**
 * Ein Tisch im Turnier: ein Server-Tisch, an dem nur die Gesetzten Platz nehmen. Er beginnt von selbst, sobald alle da
 * sind, und meldet am Ende die Punkte an das Turnier (server/turnier.ts).
 */
import { TURNIER_WAIT_MS } from '../turnier';
import type { TableGame, TableSetup, TurnierTableView } from './protocol';

export interface TurnierTableInfo {
  /** Turnier. */
  id: string;
  name: string;
  game: TableGame;
  setup: TableSetup;
  round: number;
  rounds: number;
  table: number;
  /** Beginn der Runde. */
  since: number;
  players: { id: string; name: string }[];
}

/** Ein Platz im Raum, soweit der Turniertisch ihn braucht. */
interface Seat {
  link: unknown;
  /** Spieler im Turnier (Konto-Nummer, vom Server geprüft). */
  entrant?: string;
}

export const NOT_HERE_TEXT = 'An diesem Tisch sitzen in dieser Runde andere.';

export class TurnierTisch {
  constructor(
    public info: TurnierTableInfo,
    private io: {
      /** Konto-Nummer zu einem Anmeldecode. */
      who(account: string): Promise<string | null>;
      now(): number;
    },
  ) {}

  /** Wer das ist, wenn er hier gesetzt ist, sonst null. */
  async entrant(account?: string): Promise<{ id: string; name: string } | null> {
    const id = account ? await this.io.who(account) : null;
    return this.info.players.find((p) => p.id === id) ?? null;
  }

  private missing(seats: readonly Seat[]) {
    return this.info.players.filter((p) => !seats.some((s) => s.link && s.entrant === p.id));
  }

  private waitMs() {
    return Math.max(0, this.info.since + TURNIER_WAIT_MS - this.io.now());
  }

  complete(seats: readonly Seat[]): boolean {
    return !this.missing(seats).length;
  }

  /** Ohne die Fehlenden anfangen darf der Tisch erst nach der Wartezeit. */
  mayStart(seats: readonly Seat[]): boolean {
    return this.complete(seats) || this.waitMs() === 0;
  }

  view(seats: readonly Seat[]): TurnierTableView {
    const { id, name, round, rounds, table } = this.info;
    return { id, name, round, rounds, table, missing: this.missing(seats).map((p) => p.name), waitMs: this.waitMs() };
  }
}
