/**
 * Der gemeinsame Teil der Online-Tische von Skat und Bauernskat beim Gastgeber (oder am Server): Bereitschaft,
 * Vertretung durch einen Computer, Wecker und die Anzeige beim Gastgeber. Was gespielt wird, steht in
 * `SkatHostCore` und `BauernHostCore`. Ohne React (testbar mit eigener Uhr).
 */
import type { PushKind } from '../../net/push-texts';
import type { Look } from '../../net/protocol';
import type { HostRoom } from '../../net/room';
import type { SeatInfo } from '../../net/take-over';

export interface HostClock {
  set(fn: () => void, ms: number): unknown;
  clear(id: unknown): void;
}

export const REAL_CLOCK: HostClock = { set: (f, ms) => setTimeout(f, ms), clear: (id) => clearTimeout(id as ReturnType<typeof setTimeout>) };

/** Gespeicherter Tisch am Server. */
export interface SavedTable<T> {
  table: T;
  ready: number[];
}

/** `T`: Tisch, `A`: Zug. Unterklassen rufen am Ende ihres Konstruktors `changed()`. */
export abstract class TableHost<T extends { standIns: number[] }, A> {
  /** Wartezeit der Computer (Faktor auf die Standard-Pausen, 0 in Tests). */
  tempo = 1;
  private timer: unknown = null;
  private subs: (() => void)[] = [];

  constructor(
    protected room: HostRoom,
    public table: T,
    private clock: HostClock,
    public ready: number[],
  ) {
    room.started = true;
    room.setHandlers({
      act: (p, action) => this.act(p, action as unknown as A),
      ready: (p, game) => this.markReady(p, game),
      more: (p, n) => this.more(p, n),
      presence: (p, online) => {
        // Zurück: Der Computer gibt den Platz wieder ab.
        if (online && this.table.standIns.includes(p)) this.setStandIn(p, false);
        else this.changed();
      },
      replace: (p) => this.setStandIn(p, true),
      seats: () => this.seats(),
      take: (p, name) => this.set(this.taken(p, name)),
    });
  }

  /** Zug eines Menschen: nur für den eigenen Sitz, ungültige Züge werden verworfen. */
  abstract act(p: number, a: A): boolean;
  /** Nach dem Ende: Teilnehmer `p` möchte noch `n` Runden (Bauernskat: Spiele) weiterspielen (0 = doch nicht). */
  abstract more(p: number, n: number): void;
  /** Gilt ein „weiter“ für Spiel Nummer `game` gerade? */
  protected abstract awaitsReady(game: number): boolean;
  /** Teilnehmer, auf deren „weiter“ der Tisch wartet: verbunden und selbst am Spiel. */
  protected abstract present(): number[];
  /** Der Tisch, nachdem Platz `p` an den Computer gegangen (`on`) oder zurückgegeben ist. */
  protected abstract withComputer(p: number, on: boolean): T;
  /** Die Plätze am Tisch: Wo spielt ein Computer, den ein Mensch ablösen kann? (Bauernskat: nirgends.) */
  protected seats(): SeatInfo[] {
    return [];
  }
  /** Der Tisch, nachdem ein neuer Mensch `name` den Computer auf Platz `p` abgelöst hat. */
  protected taken(_p: number, _name: string): T {
    return this.table;
  }
  /** Nach jeder Änderung: weiter, wenn alle bereit sind, sonst den Stand verteilen und den nächsten Zug planen. */
  abstract changed(): void;

  /** Stand zum Speichern (Server-Tisch). */
  snapshot(): SavedTable<T> {
    return { table: this.table, ready: [...this.ready] };
  }

  /** Für die Anzeige beim Gastgeber. Liefert eine Abmeldung. */
  subscribe(cb: () => void): () => void {
    this.subs.push(cb);
    return () => (this.subs = this.subs.filter((f) => f !== cb));
  }

  /** „Nächstes Spiel“ gedrückt (`game`: Nummer des Spiels, für das es gilt). */
  markReady(p: number, game: number) {
    if (!this.awaitsReady(game) || this.ready.includes(p)) return;
    this.ready = [...this.ready, p];
    this.changed();
  }

  /** Wer noch „weiter“ drücken muss. */
  waitingFor(): number[] {
    return this.present().filter((p) => !this.ready.includes(p));
  }

  /** Alle Anwesenden sind bereit. Ist gerade niemand verbunden, bleibt die Abrechnung stehen. */
  protected allReady(): boolean {
    return this.ready.some((p) => this.room.isOnline(p)) && this.waitingFor().length === 0;
  }

  stop() {
    if (this.timer !== null) this.clock.clear(this.timer);
    this.timer = null;
  }

  protected set(t: T) {
    this.table = t;
    this.changed();
  }

  /** Jedem seine Sicht schicken (`watchView`: Sicht der Zuschauer, falls es welche geben kann) und die eigene Anzeige erneuern. */
  protected publish(view: (p: number) => T, attention: Map<number, PushKind>, schedule: () => void, watchView?: (look: Look) => T) {
    this.room.sendState((p) => view(p) as never, this.ready, [], attention, watchView && ((look) => watchView(look) as never));
    schedule();
    this.subs.forEach((f) => f());
  }

  protected later(ms: number, f: () => void) {
    this.timer = this.clock.set(() => {
      this.timer = null;
      f();
    }, ms);
  }

  private setStandIn(p: number, on: boolean) {
    const rest = this.table.standIns.filter((x) => x !== p);
    this.set({ ...this.withComputer(p, on), standIns: on ? [...rest, p] : rest });
  }
}

/** Plätze einer Teilnehmerliste; `again`: Beginnt das Ansagen neu, wenn hier jemand einsteigt? */
export const seatsOf = (players: readonly { name: string; computer: boolean }[], standIns: readonly number[], again: (p: number) => boolean = () => false): SeatInfo[] =>
  players.map(({ name, computer }, p) => (computer && !standIns.includes(p) ? { name, computer: true, ...(again(p) ? { again: true } : {}) } : { name, computer: false }));

/** Teilnehmerliste, nachdem `name` den Computer auf Platz `p` abgelöst hat. */
export const withHuman = <P extends { name: string; computer: boolean }>(players: readonly P[], p: number, name: string): P[] => players.map((pl, i) => (i === p ? { ...pl, name, computer: false } : pl));

/** Gespeicherte Teilnehmerliste („bereit“), auch wenn der Stand beschädigt ist. */
export const savedReady = (x: unknown): number[] => (Array.isArray(x) ? x.filter((n) => Number.isInteger(n)) : []);
