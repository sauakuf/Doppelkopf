import { type BotLevel, type BotStyle, type GameAction, type GameState, PLAYER_COUNT_RANGE, type QuitChoice, type Seat, applyAction, botAction, setQuitRequest } from '@doppelkopf/engine';
import { type Table, actorOf, applyLevelVote, levelTargets, advance, botAccusationOf, attentionOf, botDelay, gameKeyOf, LAST_CARD_MS, isComputerSeat, lastCardPlay, levelOf, newOnlineTable, onlineRules, readyNeeded, resolveVote, withComputer, withdrawVote, moreAgreed, playOn, voteMore } from '../table-logic';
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

/** So viele Computer können höchstens am Tisch sitzen. */
export const MAX_BOTS: readonly number[] = Array.from({ length: PLAYER_COUNT_RANGE.max - 1 }, (_, i) => i);

const humansOf = (t: Table) => t.session.players.flatMap((p, i) => (p.computer ? [] : [i]));

/** Stufen, die ein Online-Tisch annimmt (Zufall gibt es nur gegen den Computer am eigenen Gerät). */
export const SERVER_BOT_LEVELS: readonly BotLevel[] = ['leicht', 'mittel', 'schwer', 'profi', 'gott'];

/**
 * Ein Online-Tisch ohne eigenes Gerät des Gastgebers (läuft auf dem Server): dieselben Abläufe wie
 * `useHostGame`, nur ohne React. Alle Menschen sind verbunden und sehen nur ihre eigenen Karten;
 * die Computer ziehen hier.
 */
export class HostCore {
  table: Table;
  ready: number[] = [];
  votes: Record<number, QuitChoice> = {};
  private timer: unknown = null;
  private blockUntil = 0;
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
  ) {
    this.table = table;
    room.setHandlers({
      lobby: () => {},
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
        if (game !== this.table.session.games.length || this.ready.includes(p)) return;
        this.ready = [...this.ready, p];
        this.changed();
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
      withdraw: (p) => {
        const t = this.table;
        const quitRequested = t.session.players.map((_, i) => (i === p ? false : (t.session.quitRequested?.[i] ?? false)));
        const next = { ...t, session: { ...t.session, quitRequested } };
        this.set(t.pendingVote && !quitRequested.some(Boolean) ? withdrawVote(next) : next);
      },
      more: (p, rounds) => this.set(voteMore(this.table, p, rounds)),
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
    });
    this.changed();
  }

  /** Startet einen Server-Tisch mit den Teilnehmern des Raums. */
  static start(room: HostRoom, rounds: number, level: BotLevel, clock: CoreClock, seed?: number, winChance: number[] = [], moveTime = 0, style: BotStyle = 'normal', rules: unknown = undefined, tips: number[] = [], seats?: number): HostCore {
    room.started = true;
    // „profi2“ gibt es nicht mehr: alte Vorschläge spielen als Profi.
    const lv: BotLevel = (level as string) === 'profi2' ? 'profi' : SERVER_BOT_LEVELS.includes(level) ? level : 'mittel';
    const r = Math.max(1, Math.min(10, Math.round(rounds) || 4));
    return new HostCore(room, newOnlineTable(room.names(), r, seed, { seats, levels: MAX_BOTS.map(() => lv), styles: MAX_BOTS.map(() => style), rules: onlineRules(winChance, moveTime, rules ?? undefined, tips) }), clock);
  }

  snapshot(): SavedCore {
    return { table: serializeTable(this.table), ready: [...this.ready], votes: { ...this.votes } };
  }

  /** Gespeicherten Tisch fortsetzen (nach einem Neustart des Servers). Die Computer ziehen gleich weiter. */
  static restore(room: HostRoom, saved: SavedCore, clock: CoreClock): HostCore {
    const core = new HostCore(room, restoreTable(saved.table), clock);
    core.ready = Array.isArray(saved.ready) ? saved.ready : [];
    core.votes = saved.votes && typeof saved.votes === 'object' ? saved.votes : {};
    core.changed();
    return core;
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
    const t = this.table;
    // Nach einer Ansage kurz warten, damit alle sie sehen.
    const key = gameKeyOf(t);
    const count = t.game.announcements.length;
    if (key === this.ann.key && count > this.ann.count) this.blockUntil = this.clock.now() + 2000;
    this.ann = { key, count };

    // Wer gerade nicht verbunden ist, hält „Weiter“ und das Abstimmen über das Aufhören nicht auf.
    const humans = humansOf(t).filter((h) => this.room.isOnline(h));
    if (humans.length > 0 && t.game.phase === 'finished' && !t.pendingVote && !t.session.finished && readyNeeded(t, humans).every((h) => this.ready.includes(h))) return this.set(advance(t));
    if (t.pendingVote && humans.length > 0 && humans.every((h) => this.votes[h])) return this.set(resolveVote(t, humans.map((h) => this.votes[h]!)));
    if (moreAgreed(t, humans)) return this.set(playOn(t, t.session.more!.rounds));
    const votes = Object.keys(this.votes).map(Number);
    this.room.sendState((p) => viewFor(t, p), this.ready, votes, attentionOf(t, this.ready, votes), (look) => viewForWatcher(t, look));
    this.schedule();
    this.onChanged?.();
  }

  private schedule() {
    this.stop();
    const t = this.table;
    const g = t.game;
    // Hat ein Computer ein Falschbedienen bemerkt, ruft er zuerst.
    const accusation = botAccusationOf(t);
    if (accusation) {
      this.timer = this.clock.set(() => {
        this.timer = null;
        const cur = this.table;
        if (cur.game !== g) return;
        try {
          this.set({ ...cur, game: applyAction(cur.game, accusation) });
        } catch {
          // sollte nicht vorkommen
        }
      }, 900);
      return;
    }
    const actor = actorOf(g);
    if (actor === null) return;
    if (!isComputerSeat(t, actor)) {
      // Letzte Karte: nichts mehr zu entscheiden, nach kurzer Wartezeit von selbst legen.
      const last = lastCardPlay(g);
      if (last) {
        this.timer = this.clock.set(() => {
          this.timer = null;
          const cur = this.table;
          if (cur.game !== g) return;
          try {
            this.set({ ...cur, game: applyAction(cur.game, last) });
          } catch {
            // sollte nicht vorkommen
          }
        }, LAST_CARD_MS);
        return;
      }
      // Zeitlimit je Zug: danach zieht ein Computer (Mittel) für den Spieler.
      const limit = g.config.rules.moveTimeSec ?? 0;
      if (limit <= 0 || g.phase === 'finished' || humansOf(t).length < 2) return;
      this.timer = this.clock.set(() => {
        this.timer = null;
        const cur = this.table;
        if (cur.game !== g) return;
        const a = this.bot(g, actor, 'mittel');
        if (!a) return;
        try {
          this.set({ ...cur, game: applyAction(cur.game, a) });
        } catch {
          // sollte nicht vorkommen
        }
      }, limit * 1000);
      return;
    }
    this.timer = this.clock.set(() => {
      this.timer = null;
      const cur = this.table;
      if (cur.game !== g) return;
      const a = this.bot(g, actor, levelOf(cur, actor));
      if (!a) return;
      try {
        this.set({ ...cur, game: applyAction(cur.game, a) });
      } catch {
        // sollte nicht vorkommen
      }
    }, botDelay(g, 'normal', this.blockUntil, this.clock.now()));
  }
}
