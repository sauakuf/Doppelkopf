import { type BotLevel, type BotStyle, dealsPlayed, ownShares, ratingKey } from '@doppelkopf/engine';
import { HostRoom, type RoomNotify } from './room';
import { type CoreClock, HostCore } from './host-core';
import type { Link } from './transport';

/** Eine WebSocket-artige Verbindung des Servers. */
export interface SocketLike {
  send(text: string): void;
  close(): void;
  onMessage(cb: (text: string) => void): void;
  onClose(cb: () => void): void;
}

/**
 * Server-Tisch („geheim“): Der Server mischt, verteilt und rechnet die Computer. Jeder Mensch, auch
 * wer den Tisch eröffnet hat, bekommt nur seine eigene Sicht. Dieselbe Klasse läuft im Cloudflare-
 * Worker und im Testserver auf dem eigenen Rechner.
 */
/** Eine beendete Spielrunde (ein ganzes Spiel) am Server-Tisch: je Teilnehmer Ranglisten-Schlüssel und Endstand. */
export interface FinishedGame {
  keys: string[];
  /** War der Teilnehmer ein Computer (von Anfang an, nicht nur vertretungsweise)? */
  computer: boolean[];
  /** Anmeldecode des Spielerkontos je Teilnehmer (null: Gast oder Computer). */
  accounts?: (string | null)[];
  totals: number[];
  /** Gespielte Runden (ohne geschmissene). */
  deals: number;
  /** Je Teilnehmer der Anteil selbst gespielter Spiele (der Rest: vom Computer vertreten). Fehlt: alle 1. */
  shares?: number[];
}

export class SecretTable {
  readonly room: HostRoom;
  core: HostCore | null = null;
  private links = 0;
  lastSeen: number;

  constructor(
    private clock: CoreClock,
    private onGame?: (g: FinishedGame) => void,
    /** Benachrichtigungen (Web Push über den Server), siehe server/push.ts. */
    push?: RoomNotify['push'],
  ) {
    this.lastSeen = clock.now();
    this.room = new HostRoom(
      '',
      {
        lobby() {},
        act() {},
        ready() {},
        quit() {},
        vote() {},
        withdraw() {},
        presence() {},
        start: (_p, rounds: number, level: BotLevel, winChance: number[], moveTime: number, style: BotStyle, rules: unknown, tips: number[]) => {
          if (this.core) return;
          const core = HostCore.start(this.room, rounds, level, this.clock, undefined, winChance, moveTime, style, rules, tips);
          // Menschen behalten ihren Namen als Schlüssel, auch wenn kurz ein Computer für sie zieht.
          const humans = new Set(core.table.session.players.filter((p) => !p.computer).map((p) => p.name));
          core.onSessionFinished = (t) => {
            if (!this.onGame) return;
            const s = t.session;
            const keys = s.players.map((p) => (humans.has(p.name) ? p.name : ratingKey(p)));
            const accounts = this.room.accounts();
            this.onGame({ keys, computer: s.players.map((p) => !humans.has(p.name)), accounts: s.players.map((p, i) => (humans.has(p.name) ? (accounts[i] ?? null) : null)), totals: [...s.totals], deals: dealsPlayed(s), shares: ownShares(s) });
          };
          this.core = core;
        },
      },
      { remoteHost: true, notify: { push, timer: { set: (f, ms) => clock.set(f, ms), clear: (id) => clock.clear(id) } } },
    );
  }

  /** Neue Verbindung: Nachrichten im Format {data} wie beim Weiterleitungs-Server. */
  connect(ws: SocketLike, account?: string | null) {
    ws.send(JSON.stringify({ type: 'ok' }));
    this.links++;
    const msgs: ((m: unknown) => void)[] = [];
    const queue: unknown[] = [];
    const closers: (() => void)[] = [];
    let closed = false;
    ws.onMessage((text) => {
      let m: { data?: unknown };
      try {
        m = JSON.parse(text) as { data?: unknown };
      } catch {
        return;
      }
      if (msgs.length) msgs.forEach((f) => f(m.data));
      else queue.push(m.data);
    });
    ws.onClose(() => {
      if (closed) return;
      closed = true;
      this.links--;
      this.lastSeen = this.clock.now();
      closers.forEach((f) => f());
    });
    const link: Link = {
      ...(account ? { account } : {}),
      send: (data) => {
        if (!closed) ws.send(JSON.stringify({ data }));
      },
      onMessage: (cb) => {
        msgs.push(cb);
        while (queue.length) cb(queue.shift());
      },
      onClose: (cb) => (closed ? cb() : closers.push(cb)),
      close: () => ws.close(),
    };
    this.room.attach(link);
  }

  /** Niemand mehr verbunden (seit `lastSeen`). */
  get empty() {
    return this.links === 0;
  }

  stop() {
    this.core?.stop();
  }
}
