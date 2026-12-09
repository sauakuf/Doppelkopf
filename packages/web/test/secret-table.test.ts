import { describe, expect, it } from 'vitest';
import { type Seat, botAction, cardId } from '@doppelkopf/engine';
import { type FinishedGame, SecretTable, type SocketLike } from '../src/net/secret-table';
import { MemoryRatingDb, ratingsResponse, recordFinished } from '../../../server/ratings';
import type { ToClient } from '../src/net/protocol';
import { actorOf } from '../src/table-logic';

/** Uhr, deren Wecker der Test selbst auslöst. */
function fakeClock() {
  let now = 0;
  const timers: { fn: () => void; at: number }[] = [];
  return {
    clock: { set: (fn: () => void, ms: number) => timers.push({ fn, at: now + ms }), clear: () => {}, now: () => now },
    flush() {
      while (timers.length) {
        timers.sort((a, b) => a.at - b.at);
        const t = timers.shift()!;
        now = Math.max(now, t.at);
        t.fn();
      }
    },
  };
}

function socket() {
  const toServer: ((t: string) => void)[] = [];
  const closers: (() => void)[] = [];
  const got: ToClient[] = [];
  const ws: SocketLike = {
    send: (t) => {
      const m = JSON.parse(t) as { type?: string; data?: ToClient };
      if (m.data) got.push(m.data);
    },
    close: () => closers.forEach((f) => f()),
    onMessage: (cb) => toServer.push(cb),
    onClose: (cb) => closers.push(cb),
  };
  return { ws, got, send: (data: unknown) => toServer.forEach((f) => f(JSON.stringify({ data }))), last: () => got.filter((m) => m.t === 'state').at(-1) as Extract<ToClient, { t: 'state' }> | undefined };
}

describe('Server-Tisch (geheim)', () => {
  it('spielt ein ganzes Spiel; jeder sieht nur seine eigenen Karten, auch wer eröffnet hat', () => {
    const { clock, flush } = fakeClock();
    const table = new SecretTable(clock);
    const till = socket();
    const anna = socket();
    table.connect(till.ws);
    till.send({ t: 'hello', name: 'Till', token: 't' });
    table.connect(anna.ws);
    anna.send({ t: 'hello', name: 'Anna', token: 'a' });
    expect(till.got).toContainEqual({ t: 'welcome', player: 0 });
    expect(anna.got).toContainEqual({ t: 'welcome', player: 1 });
    // Nur Teilnehmer 0 darf starten.
    anna.send({ t: 'start', rounds: 1, level: 'leicht' });
    expect(table.core).toBeNull();
    till.send({ t: 'start', rounds: 1, level: 'leicht' });
    expect(table.core).not.toBeNull();

    const players = [till, anna];
    for (let i = 0; i < 400; i++) {
      flush();
      const full = table.core!.table;
      if (full.game.phase === 'finished') break;
      const actor = actorOf(full.game);
      const p = full.next.seatPlayers[actor!]!;
      if (p > 1) continue;
      const me = players[p]!;
      const view = me.last()!.table.game;
      const seat = full.next.seatPlayers.indexOf(p) as Seat;
      // Die eigene Sicht: eigene Karten echt, fremde verdeckt.
      expect(view.hands[seat]!.map(cardId)).toEqual(full.game.hands[seat]!.map(cardId));
      for (let s = 0; s < 4; s++) if (s !== seat && full.game.hands[s]!.length > 1) expect(view.hands[s]!.map(cardId)).not.toEqual(full.game.hands[s]!.map(cardId));
      me.send({ t: 'act', action: botAction(view, seat, 'leicht') });
    }
    expect(table.core!.table.game.phase).toBe('finished');
    // Nach dem Spiel ist alles offen; weiter geht es, wenn beide bereit sind.
    expect(anna.last()!.table.game.hands).toEqual(table.core!.table.game.hands);
    const games = table.core!.table.session.games.length;
    till.send({ t: 'ready', game: games });
    expect(table.core!.table.session.games.length).toBe(games);
    anna.send({ t: 'ready', game: games });
    expect(table.core!.table.session.games.length).toBe(games + 1);
  });

  it('meldet die beendete Runde einmal an die Rangliste (Menschen nach Namen, Computer nach Stärke)', async () => {
    const { clock, flush } = fakeClock();
    const finished: FinishedGame[] = [];
    const db = new MemoryRatingDb();
    const table = new SecretTable(clock, (g) => {
      finished.push(g);
      recordFinished(db, g);
    });
    const till = socket();
    const anna = socket();
    table.connect(till.ws);
    till.send({ t: 'hello', name: 'Till', token: 't' });
    table.connect(anna.ws);
    anna.send({ t: 'hello', name: 'Anna', token: 'a' });
    till.send({ t: 'start', rounds: 1, level: 'leicht' });
    const players = [till, anna];
    for (let i = 0; i < 5000 && !table.core!.table.session.finished; i++) {
      flush();
      const full = table.core!.table;
      if (full.session.finished) break;
      if (full.game.phase === 'finished') {
        expect(finished).toHaveLength(0);
        const n = full.session.games.length;
        till.send({ t: 'ready', game: n });
        anna.send({ t: 'ready', game: n });
        continue;
      }
      const p = full.next.seatPlayers[actorOf(full.game)!]!;
      if (p > 1) continue;
      const seat = full.next.seatPlayers.indexOf(p) as Seat;
      players[p]!.send({ t: 'act', action: botAction(players[p]!.last()!.table.game, seat, 'leicht') });
    }
    flush();
    expect(table.core!.table.session.finished).toBe(true);
    expect(finished).toHaveLength(1);
    const g = finished[0]!;
    expect(g.keys).toEqual(['Till', 'Anna', 'Computer 1 (leicht)', 'Computer 2 (leicht)']);
    expect(g.computer).toEqual([false, false, true, true]);
    expect(g.totals).toEqual(table.core!.table.session.totals);
    const res = (await ratingsResponse(db, new URL('http://x/ratings?names=Till,Anna')).json()) as { players: { key: string; games: number; history: unknown[] }[] };
    expect(res.players.map((p) => p.games)).toEqual([1, 1]);
    expect(res.players[0]!.history).toHaveLength(1);
  });

  it('Regeln, Tipps und Spielweise des Gastgebers kommen am Server-Tisch an; Unsinn wird repariert', () => {
    const { clock } = fakeClock();
    const table = new SecretTable(clock);
    const till = socket();
    const anna = socket();
    table.connect(till.ws);
    till.send({ t: 'hello', name: 'Till', token: 't' });
    table.connect(anna.ws);
    anna.send({ t: 'hello', name: 'Anna', token: 'a' });
    till.send({ t: 'start', rounds: 1, level: 'mittel', style: 'ansager', tips: [1, 7], rules: { withNines: false, bock: true, maxSchwein: 'quatsch' } });
    const r = table.core!.table.session.settings.rules;
    expect(r.withNines).toBe(false);
    expect(r.bock).toBe(true);
    expect(r.maxSchwein).toBe('wildsau');
    expect(r.tipsPlayers).toEqual([1]);
    expect(table.core!.table.session.players.filter((p) => p.computer).every((p) => p.style === 'ansager')).toBe(true);
  });
});
