/**
 * Der gemeinsame Teil der Online-Tische neben Doppelkopf beim Gastgeber (oder am Server): Bereitschaft, Vertretung durch
 * einen Computer, Wecker und die Anzeige beim Gastgeber (`TableHost`), dazu Züge, Weiterspielen und Plätze bei fester
 * Sitzordnung (`SeatedHost`). Was gespielt wird, steht in den Unterklassen. Ohne React (testbar mit eigener Uhr).
 */
import { type MoreVote, moreAgreedIn, voteMoreIn } from '../../more-rounds';
import type { PushKind } from '../../net/push-texts';
import type { Look } from '../../net/protocol';
import type { HostRoom } from '../../net/room';
import { type Away, markAway } from '../away';
import type { RematchWishes } from '../rematch';
import { type TableExtras, moveLimit } from '../table-extras';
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
export abstract class TableHost<T extends { standIns: number[] } & TableExtras & RematchWishes & Away, A> {
  /** Wartezeit der Computer (Faktor auf die Standard-Pausen, 0 in Tests). */
  tempo = 1;
  private timer: unknown = null;
  /** Zählt die Planungen: Ein im Hintergrund gerechneter Zug gilt nur für den Stand, für den er bestellt war. */
  private planned = 0;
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
      rematch: (p, game, on) => this.wishRematch(p, game, on),
      presence: (p, online) => {
        // Zurück: Der Computer gibt den Platz wieder ab.
        if (online && this.table.standIns.includes(p)) this.setStandIn(p, false);
        else this.changed();
      },
      replace: (p) => this.setStandIn(p, true),
      seats: () => this.seats(),
      take: (p, name) => this.set(this.joined(this.taken(p, name), p)),
    });
  }

  /** Zug eines Menschen: nur für den eigenen Sitz, ungültige Züge werden verworfen. */
  abstract act(p: number, a: A): boolean;
  /** Nach dem Ende: Teilnehmer `p` möchte noch `n` Runden (Bauernskat: Spiele) weiterspielen (0 = doch nicht). */
  abstract more(p: number, n: number): void;
  /** Gilt ein „weiter“ für Spiel Nummer `game` gerade? */
  protected abstract awaitsReady(game: number): boolean;
  /** Könnte es jetzt eine Revanche mit denselben Karten geben (Hausregel)? */
  protected abstract canRematch(): boolean;
  /** Teilnehmer, auf deren „weiter“ der Tisch wartet: verbunden und selbst am Spiel. */
  protected present(): number[] {
    return this.players().flatMap((pl, i) => (!pl.computer && this.room.isOnline(i) ? [i] : []));
  }
  /** Der Tisch, nachdem Platz `p` an den Computer gegangen (`on`) oder zurückgegeben ist. */
  protected abstract withComputer(p: number, on: boolean): T;
  /** Alle am Tisch, in der Reihenfolge der Teilnehmer. */
  protected abstract players(): readonly { name: string; computer: boolean }[];
  /** Die Plätze am Tisch: Wo spielt ein Computer, den ein Mensch ablösen kann? */
  protected seats(): SeatInfo[] {
    return seatsOf(this.players(), this.table.standIns);
  }
  /** Der Tisch, nachdem ein neuer Mensch `name` den Computer auf Platz `p` abgelöst hat. */
  protected abstract taken(p: number, name: string): T;
  /** Nummer des laufenden (oder eben beendeten) Spiels in der Partie. */
  protected abstract gameNo(): number;
  protected abstract running(): boolean;
  /** Hat auf Platz `p` am Tisch `_t` im laufenden Spiel schon der Computer gespielt, den ein Mensch gerade ablöst? */
  protected begun(_t: T, _p: number): boolean {
    return true;
  }

  /** Was der Computer auf Platz `p` bisher gespielt hat, zählt nicht für den Neuen (`Away`). */
  private joined(t: T, p: number): T {
    const games = this.gameNo() + (this.running() && !this.begun(t, p) ? 0 : 1);
    return Array.from({ length: games }, (_, game) => game).reduce((x, game) => markAway(x, [p], game), t);
  }

  /** `this.table`, in dem festgehalten ist, für wen gerade ein Computer spielt. */
  protected tracked(): T {
    return this.running() ? markAway(this.table, this.table.standIns, this.gameNo()) : this.table;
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

  /**
   * Teilnehmer `p` möchte dieselben Karten noch einmal (oder doch nicht). Das heißt zugleich „weiter“. Wer schon
   * weitergedrückt hatte, wird noch einmal gefragt, denn den Wunsch kannte er da noch nicht.
   */
  wishRematch(p: number, game: number, on: boolean) {
    if (!this.awaitsReady(game) || !this.canRematch() || !this.played().includes(p)) return;
    const others = (this.table.rematch ?? []).filter((x) => x !== p);
    const rematch = on ? [...others, p] : others;
    this.ready = on ? rematch : this.ready;
    this.set({ ...this.table, rematch });
  }

  /** Menschen, die das beendete Spiel mitgespielt haben: Sie alle müssen die Revanche wollen. */
  protected played(): number[] {
    return this.players().flatMap((p, i) => (p.computer ? [] : [i]));
  }

  protected rematchAgreed(): boolean {
    const played = this.played();
    return played.length > 0 && this.canRematch() && played.every((p) => this.table.rematch?.includes(p));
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
    this.planned++;
  }

  protected set(t: T) {
    this.table = t;
    this.table = this.tracked();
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

  /** Nach der Pause `ms` ziehen; der Zug darf solange noch im Hintergrund gerechnet werden. */
  protected laterMove(move: A | null | Promise<A | null>, ms: number, apply: (a: A) => void) {
    if (!(move instanceof Promise)) {
      if (move) this.later(ms, () => apply(move));
      return;
    }
    const until = Date.now() + ms;
    const { planned } = this;
    void move.then((a) => {
      if (a && this.planned === planned) this.later(Math.max(0, until - Date.now()), () => apply(a));
    });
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

interface SeatedPlayer {
  name: string;
  computer: boolean;
}

/** Tische, an denen Teilnehmer und Sitz dasselbe sind: Bauernskat, Mau-Mau, Rommé, Stiche ansagen und Schwimmen. */
export abstract class SeatedHost<P extends SeatedPlayer, T extends { players: P[]; standIns: number[]; more?: MoreVote } & TableExtras & RematchWishes & Away, A extends { seat: number }> extends TableHost<T, A> {
  constructor(room: HostRoom, table: T, clock: HostClock = REAL_CLOCK, ready: number[] = []) {
    super(room, table, clock, ready);
    this.changed();
  }

  /** Ist das Spiel aus? Dann wartet der Tisch auf „weiter“. */
  protected abstract over(): boolean;
  /** Ist die ganze Partie zu Ende? Dann kann man nur noch weiterspielen. */
  protected abstract finished(): boolean;
  /** Nummer des Spiels, für das ein „weiter“ gilt. */
  protected abstract no(): number;
  /** Wer am Zug ist. */
  protected abstract turn(): number | null;
  /** Der Tisch nach Zug `a`. Wirft bei einem ungültigen Zug. */
  protected abstract after(a: A): T;
  /** Das nächste Spiel, bei `rematch` mit denselben Karten. */
  protected abstract next(rematch: boolean): T;
  /** So viele Spiele kann man nach dem Ende noch weiterspielen. */
  protected abstract moreGames(): readonly number[];
  /** Die Partie, um `games` Spiele verlängert. */
  protected abstract playOn(t: T, games: number): T;
  /** Was Teilnehmer `p` sehen darf. */
  protected abstract view(p: number): T;
  /** Was Zuschauer sehen dürfen. */
  protected abstract watchView(look: Look): T;
  /** Den nächsten Zug planen; der alte Wecker ist schon aus. */
  protected abstract plan(): void;

  act(p: number, a: A): boolean {
    if (!a || typeof a !== 'object' || a.seat !== p || !this.table.players[p] || this.table.players[p]!.computer) return false;
    return this.apply(a);
  }

  /** Zug ausführen, wenn er gilt. */
  protected apply(a: A): boolean {
    try {
      this.set(this.after(a));
      return true;
    } catch {
      return false;
    }
  }

  more(p: number, games: number) {
    if (this.finished()) this.set({ ...this.table, more: voteMoreIn(this.moreSession(), p, games, this.moreGames()).more });
  }

  private moreSession() {
    return { finished: this.finished(), players: this.table.players, more: this.table.more };
  }

  protected gameNo() {
    return this.no();
  }

  protected running() {
    return !this.over();
  }

  protected awaitsReady(game: number): boolean {
    return this.over() && !this.finished() && game === this.no();
  }

  protected players() {
    return this.table.players;
  }

  protected withComputer(p: number, on: boolean): T {
    return { ...this.table, players: this.table.players.map((pl, i) => (i === p ? { ...pl, computer: on } : pl)) };
  }

  protected taken(p: number, name: string): T {
    return { ...this.table, players: withHuman(this.table.players, p, name) };
  }

  changed() {
    if (this.room.dealt(this.over())) return;
    if (this.awaitsReady(this.no()) && this.allReady()) {
      this.ready = [];
      return this.set(this.next(this.rematchAgreed()));
    }
    if (moreAgreedIn(this.moreSession(), this.present())) {
      const { more, ...rest } = this.table;
      return this.set(this.playOn(rest as T, more!.rounds));
    }
    // Jede Änderung plant neu, der Wecker gilt also immer für den aktuellen Stand.
    const schedule = () => {
      this.stop();
      this.plan();
    };
    this.publish((p) => this.view(p), this.attention(), schedule, (look) => this.watchView(look));
  }

  /** Wird Teilnehmer `p` nach dem Spiel um sein „weiter“ gebeten? */
  protected asked(p: number): boolean {
    return !this.table.players[p]!.computer;
  }

  /** Wer gerade gebraucht wird: am Zug, oder nach dem Spiel noch ohne „weiter“. */
  private attention(): Map<number, PushKind> {
    const { players } = this.table;
    if (this.over()) return new Map(this.finished() ? [] : players.flatMap((_, p): [number, PushKind][] => (this.asked(p) && !this.ready.includes(p) ? [[p, 'ready']] : [])));
    const turn = this.turn();
    return new Map(turn !== null && !players[turn]!.computer ? [[turn, 'turn']] : []);
  }
}

/** Plätze einer Teilnehmerliste; `again`: Beginnt das Ansagen neu, wenn hier jemand einsteigt? */
export const seatsOf = (players: readonly { name: string; computer: boolean }[], standIns: readonly number[], again: (p: number) => boolean = () => false): SeatInfo[] =>
  players.map(({ name, computer }, p) => (computer && !standIns.includes(p) ? { name, computer: true, ...(again(p) ? { again: true } : {}) } : { name, computer: false }));

/** Teilnehmerliste, nachdem `name` den Computer auf Platz `p` abgelöst hat. */
export const withHuman = <P extends { name: string; computer: boolean }>(players: readonly P[], p: number, name: string): P[] => players.map((pl, i) => (i === p ? { ...pl, name, computer: false } : pl));

/** Gespeicherte Teilnehmerliste („bereit“), auch wenn der Stand beschädigt ist. */
export const savedReady = (x: unknown): number[] => (Array.isArray(x) ? x.filter((n) => Number.isInteger(n)) : []);
