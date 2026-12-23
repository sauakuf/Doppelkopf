/**
 * Der gemeinsame Teil der Online-Tische von Skat und Bauernskat beim Gastgeber (oder am Server): Bereitschaft,
 * Vertretung durch einen Computer, Wecker und die Anzeige beim Gastgeber. Was gespielt wird, steht in
 * `SkatHostCore` und `BauernHostCore`. Ohne React (testbar mit eigener Uhr).
 */
import type { PushKind } from '../../net/push-texts';
import type { Look } from '../../net/protocol';
import type { HostRoom } from '../../net/room';
import { type TableExtras, moveLimit } from '../table-extras';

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
export abstract class TableHost<T extends { standIns: number[] } & TableExtras, A> {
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
  /** Alle am Tisch, in der Reihenfolge der Teilnehmer. */
  protected abstract players(): readonly { computer: boolean }[];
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

  /**
   * Teilnehmer `p` ist als Mensch am Zug: Nach Ablauf des Zeitlimits macht `move` den Zug für ihn (ein Computer der
   * Stärke „mittel“). Das Limit folgt nicht dem Tempo der Computer und gilt nur, wenn mindestens zwei Menschen spielen.
   */
  protected onTimeout(p: number | null, move: () => void) {
    const sec = moveLimit(this.table, this.players());
    if (sec && p !== null && this.players()[p]?.computer === false) this.later(sec * 1000, move);
  }

  private setStandIn(p: number, on: boolean) {
    const rest = this.table.standIns.filter((x) => x !== p);
    this.set({ ...this.withComputer(p, on), standIns: on ? [...rest, p] : rest });
  }
}

/** Gespeicherte Teilnehmerliste („bereit“), auch wenn der Stand beschädigt ist. */
export const savedReady = (x: unknown): number[] => (Array.isArray(x) ? x.filter((n) => Number.isInteger(n)) : []);
