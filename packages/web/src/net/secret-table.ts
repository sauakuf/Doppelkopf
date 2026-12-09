import { type BotLevel, type BotStyle, type GameResult, ratingKey } from '@doppelkopf/engine';
import { HostRoom } from './room';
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
/** Ein beendetes Spiel am Server-Tisch: Ranglisten-Schlüssel auf Sitz 0–3 und das Ergebnis. */
export interface FinishedGame {
  keys: string[];
  /** Saß auf dem Sitz ein Computer (von Anfang an, nicht nur vertretungsweise)? */
  computer: boolean[];
  result: GameResult;
}

export class SecretTable {
  readonly room: HostRoom;
  core: HostCore | null = null;
  private links = 0;
  lastSeen: number;

  constructor(
    private clock: CoreClock,
    private onGame?: (g: FinishedGame) => void,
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
        start: (_p, rounds: number, level: BotLevel, winChance: number[], moveTime: number, style: BotStyle) => {
          if (this.core) return;
          const core = HostCore.start(this.room, rounds, level, this.clock, undefined, winChance, moveTime, style);
          // Menschen behalten ihren Namen als Schlüssel, auch wenn kurz ein Computer für sie zieht.
          const humans = new Set(core.table.session.players.filter((p) => !p.computer).map((p) => p.name));
          core.onGameFinished = (t) => {
            const result = t.game.result;
            if (!result || !this.onGame) return;
            const players = t.next.seatPlayers.map((i) => t.session.players[i]!);
            const keys = players.map((p) => (humans.has(p.name) ? p.name : ratingKey(p)));
            this.onGame({ keys, computer: players.map((p) => !humans.has(p.name)), result });
          };
          this.core = core;
        },
      },
      { remoteHost: true },
    );
  }

  /** Neue Verbindung: Nachrichten im Format {data} wie beim Weiterleitungs-Server. */
  connect(ws: SocketLike) {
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
