import { type BotLevel, type GameAction, type GameState, type QuitChoice, type Seat, applyAction, botAction, setQuitRequest } from '@doppelkopf/engine';
import {
  ACCUSE_MS,
  LAST_CARD_MS,
  REVEAL_MS,
  type OnlineSetup,
  type Table,
  actorOf,
  addSeat,
  PLAY_ON_MS,
  advanceOnline,
  allDeclared,
  applyLevelVote,
  attentionOf,
  botAccusationOf,
  botDelay,
  canAddSeat,
  declaredTracker,
  extraSeats,
  gameKeyOf,
  humansOf,
  isComputerSeat,
  lastCardPlay,
  levelOf,
  levelTargets,
  moreAgreed,
  moveLimitSec,
  playOn,
  readyNeeded,
  resolveVote,
  seatInfos,
  startOnlineTable,
  takeOverSeat,
  voteMore,
  wishRematch,
  withComputer,
  withdrawQuit,
} from '../table-logic';
import type { HostRoom } from './room';
import { viewFor, viewForWatcher } from './redact';
import { type SavedTable, restoreTable, serializeTable } from '../persist';

/** Gespeicherter Server-Tisch: Spielstand plus „Weiter“ und Abstimmungen. */
export interface SavedCore {
  table: SavedTable;
  ready: number[];
  votes: Record<number, QuitChoice>;
}

export interface CoreClock {
  set(fn: () => void, ms: number): unknown;
  clear(id: unknown): void;
  now(): number;
}

/** Stufen, die ein Online-Tisch annimmt (Zufall gibt es nur gegen den Computer am eigenen Gerät). */
export const SERVER_BOT_LEVELS: readonly BotLevel[] = ['leicht', 'mittel', 'schwer', 'profi', 'gott'];

/**
 * Ein Online-Tisch ohne eigenes Gerät des Gastgebers (läuft auf dem Server): dieselben Abläufe wie
 * `useHostGame`, nur ohne React. Alle Menschen sind verbunden und sehen nur ihre eigenen Karten;
 * die Computer ziehen hier.
 */
export class HostCore {
  table: Table;
  ready: number[];
  votes: Record<number, QuitChoice>;
  private timer: unknown = null;
  private blockUntil = 0;
  private revealUntil = 0;
  private playOnAt = 0;
  private declared = declaredTracker();
  private ann = { key: -1, count: 0 };
  /** Wird einmal aufgerufen, wenn die ganze Spielrunde endet (z. B. für die Rangliste auf dem Server). */
  onSessionFinished: ((t: Table) => void) | null = null;
  /** Nach jeder Änderung (z. B. um den Stand zu speichern). */
  onChanged: (() => void) | null = null;

  constructor(
    private room: HostRoom,
    table: Table,
    private clock: CoreClock,
    private bot: (g: GameState, seat: Seat, level: BotLevel) => GameAction | null = (g, s, l) => botAction(g, s, l),
    saved: Partial<SavedCore> = {},
  ) {
    this.table = table;
    this.ready = Array.isArray(saved.ready) ? saved.ready : [];
    this.votes = saved.votes && typeof saved.votes === 'object' ? saved.votes : {};
    room.setHandlers({
      act: (p, action) => {
        const t = this.table;
        // Wer vertreten wird („kurz weg“), zieht nicht selbst.
        if (action.seat !== t.next.seatPlayers.indexOf(p) || t.session.players[p]?.computer) return;
        try {
          this.set({ ...t, game: applyAction(t.game, action) });
        } catch {
          // ungültiger Zug: verwerfen
        }
      },
      ready: (p, game) => {
        const t = this.table;
        if (game !== t.session.games.length) return;
        // Beim letzten Spiel heißt „weiter“: zur Siegerehrung, also doch keine weiteren Runden.
        const withdraws = !t.session.finished && !!t.session.more?.yes.includes(p);
        if (this.ready.includes(p) && !withdraws) return;
        if (!this.ready.includes(p)) this.ready = [...this.ready, p];
        if (withdraws) this.set(voteMore(t, p, 0));
        else this.changed();
      },
      rematch: (p, game, on) => {
        const t = this.table;
        if (game !== t.session.games.length || t.game.phase !== 'finished') return;
        if (!this.ready.includes(p)) this.ready = [...this.ready, p];
        this.set(wishRematch(t, p, on));
      },
      quit: (p, wanted) => {
        // Nach dem Spiel zählt „Ich möchte aufhören“ zugleich als „weiter“: Sonst wartet der Tisch auf ein „Weiter“, das nicht kommt.
        const t = this.table;
        if (wanted && t.game.phase === 'finished' && !t.pendingVote && !this.ready.includes(p)) this.ready = [...this.ready, p];
        this.set({ ...t, session: setQuitRequest(t.session, p, wanted) });
      },
      vote: (p, choice) => {
        this.votes = { ...this.votes, [p]: choice };
        this.changed();
      },
      withdraw: (p) => this.set(withdrawQuit(this.table, p)),
      more: (p, rounds) => {
        const t = voteMore(this.table, p, rounds);
        // In der Abrechnung des letzten Spiels zählt der Wunsch zugleich als „weiter“.
        if (!t.session.finished && t.session.more?.yes.includes(p) && !this.ready.includes(p)) this.ready = [...this.ready, p];
        this.set(t);
      },
      // Wer die Verbindung verliert, behält seinen Platz: Der Tisch wartet. Erst nach einer Abstimmung
      // (alle anderen dafür) zieht ein Computer für ihn, bis er zurück ist.
      presence: (p, online) => {
        const t = this.table;
        if (online && t.session.players[p]?.computer) this.set(withComputer(t, p, false));
        else this.changed();
      },
      replace: (p) => this.set(withComputer(this.table, p, true)),
      computers: () => levelTargets(this.table),
      setLevel: (target, level) => this.set(applyLevelVote(this.table, target, level)),
      seats: () => seatInfos(this.table),
      take: (p, name) => this.set(takeOverSeat(this.table, p, name)),
      extra: () => extraSeats(this.table),
      mayAdd: () => canAddSeat(this.table),
      add: (name) => this.set(addSeat(this.table, name)),
    });
    this.changed();
  }

  /** Startet einen Server-Tisch mit den Teilnehmern des Raums. */
  static start(room: HostRoom, setup: OnlineSetup, clock: CoreClock, seed?: number): HostCore {
    room.started = true;
    // „profi2“ gibt es nicht mehr: alte Vorschläge spielen als Profi.
    const level: BotLevel = (setup.level as string) === 'profi2' ? 'profi' : SERVER_BOT_LEVELS.includes(setup.level) ? setup.level : 'mittel';
    const rounds = Math.max(1, Math.min(10, Math.round(setup.rounds) || 4));
    return new HostCore(room, startOnlineTable(room.names(), { ...setup, level, rounds }, seed), clock);
  }

  snapshot(): SavedCore {
    return { table: serializeTable(this.table), ready: [...this.ready], votes: { ...this.votes } };
  }

  /** Gespeicherten Tisch fortsetzen (nach einem Neustart des Servers). Die Computer ziehen gleich weiter. */
  static restore(room: HostRoom, saved: SavedCore, clock: CoreClock): HostCore {
    return new HostCore(room, restoreTable(saved.table), clock, undefined, saved);
  }

  stop() {
    if (this.timer !== null) this.clock.clear(this.timer);
    this.timer = null;
  }

  private set(t: Table) {
    const gameChanged = gameKeyOf(t) !== gameKeyOf(this.table);
    const justFinished = t.session.finished && !this.table.session.finished;
    const playsOn = !t.session.finished && this.table.session.finished;
    this.table = t;
    if (justFinished) this.playOnAt = t.session.more ? this.clock.now() + PLAY_ON_MS : 0;
    if (justFinished && !t.session.replay) {
      try {
        this.onSessionFinished?.(t);
      } catch {
        // Rangliste darf das Spiel nie aufhalten.
      }
    }
    if (gameChanged || playsOn) this.ready = [];
    if (!t.pendingVote) this.votes = {};
    this.changed();
  }

  private changed() {
    // Frisch gegeben: Wer auf einen Platz wartet, steigt jetzt ein (dann ist der neue Stand schon verteilt).
    if (this.room.dealt(this.table.game.phase === 'finished')) return;
    const t = this.table;
    // Nach einer Ansage kurz warten, damit alle sie sehen.
    const key = gameKeyOf(t);
    const count = t.game.announcements.length;
    if (key === this.ann.key && count > this.ann.count) this.blockUntil = this.clock.now() + 2000;
    this.ann = { key, count };
    // Nach der Vorbehaltsabfrage steht bei allen kurz die Übersicht in der Mitte.
    if (this.declared(key, allDeclared(t.game))) this.revealUntil = this.clock.now() + REVEAL_MS;

    // Wer gerade nicht verbunden ist, hält „Weiter“ und das Abstimmen über das Aufhören nicht auf.
    const humans = humansOf(t).filter((h) => this.room.isOnline(h));
    if (humans.length > 0 && t.game.phase === 'finished' && !t.pendingVote && !t.session.finished && readyNeeded(t, humans).every((h) => this.ready.includes(h))) return this.set(advanceOnline(t, humans));
    if (t.pendingVote && humans.length > 0 && humans.every((h) => this.votes[h])) return this.set(resolveVote(t, humans.map((h) => this.votes[h]!)));
    // Gleich nach dem letzten Spiel erst das Rundenende verschicken (`schedule` macht weiter), sonst sofort weiter.
    if (moreAgreed(t, humans) && this.clock.now() >= this.playOnAt) return this.set(playOn(t, t.session.more!.rounds));
    const votes = Object.keys(this.votes).map(Number);
    this.room.sendState((p) => viewFor(t, p), this.ready, votes, attentionOf(t, this.ready, votes), (look) => viewForWatcher(t, look));
    this.schedule();
    this.onChanged?.();
  }

  private schedule() {
    this.stop();
    const t = this.table;
    const g = t.game;
    if (t.session.finished && t.session.more && this.clock.now() < this.playOnAt) {
      this.timer = this.clock.set(() => {
        this.timer = null;
        this.changed();
      }, this.playOnAt - this.clock.now());
      return;
    }
    // Hat ein Computer ein Falschbedienen bemerkt, ruft er zuerst.
    const accusation = botAccusationOf(t);
    if (accusation) return this.later(ACCUSE_MS, () => accusation);
    const actor = actorOf(g);
    if (actor === null) return;
    if (isComputerSeat(t, actor)) return this.later(botDelay(g, 'normal', this.blockUntil, this.clock.now(), this.revealUntil), () => this.bot(g, actor, levelOf(this.table, actor)));
    // Letzte Karte: nichts mehr zu entscheiden, nach kurzer Wartezeit von selbst legen.
    const last = lastCardPlay(g);
    if (last) return this.later(LAST_CARD_MS, () => last);
    const limit = moveLimitSec(t);
    if (limit > 0) this.later(limit * 1000, () => this.bot(g, actor, 'mittel'));
  }

  /** Nach der Wartezeit diesen Zug ausführen, wenn das Spiel dann noch genauso steht. */
  private later(ms: number, move: () => GameAction | null) {
    const g = this.table.game;
    this.timer = this.clock.set(() => {
      this.timer = null;
      if (this.table.game !== g) return;
      const a = move();
      if (!a) return;
      try {
        this.set({ ...this.table, game: applyAction(g, a) });
      } catch {
        // sollte nicht vorkommen
      }
    }, ms);
  }
}
