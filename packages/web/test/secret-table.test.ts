import { describe, expect, it } from 'vitest';
import { type Seat, botAction, cardId } from '@doppelkopf/engine';
import { type FinishedGame, SecretTable, type SocketLike } from '../src/net/secret-table';
import { League } from '../../../server/league';
import { openSqlite } from '../../../server/sqlite-node';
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

  it('meldet die beendete Runde einmal an die Rangliste (Konten aus der Verbindung, Computer nach Stärke)', async () => {
    const { clock, flush } = fakeClock();
    const finished: FinishedGame[] = [];
    const league = new League(openSqlite());
    const tillAcc = await league.createAccount('Till');
    const table = new SecretTable(clock, (g) => finished.push(g));
    const till = socket();
    const anna = socket();
    table.connect(till.ws, tillAcc.secret);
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
    expect(g.keys).toEqual(['Till', 'Anna', 'Computer (leicht)', 'Computer (leicht)']);
    expect(g.computer).toEqual([false, false, true, true]);
    expect(g.totals).toEqual(table.core!.table.session.totals);
    expect(g.accounts).toEqual([tillAcc.secret, null, null, null]);
    await league.record(g);
    const board = league.globalBoard(tillAcc.id);
    // Till mit Konto und die Computer werden gewertet, Anna als Gast nicht.
    expect(board.players.map((p) => p.name).sort()).toEqual(['Computer (leicht)', 'Till']);
    expect(board.history[tillAcc.id]).toHaveLength(1);
  });

  it('spielt nach dem Rundenende weiter, sobald alle zustimmen, und wertet nur die neuen Spiele', () => {
    const { clock, flush } = fakeClock();
    const finished: FinishedGame[] = [];
    const table = new SecretTable(clock, (g) => finished.push(g));
    const players = [socket(), socket()];
    players.forEach((p, i) => {
      table.connect(p.ws);
      p.send({ t: 'hello', name: ['Till', 'Anna'][i], token: `t${i}` });
    });
    const [till, anna] = players as [ReturnType<typeof socket>, ReturnType<typeof socket>];
    till.send({ t: 'start', rounds: 1, level: 'leicht' });
    const session = () => table.core!.table.session;
    const playToEnd = () => {
      for (let i = 0; i < 5000 && !session().finished; i++) {
        flush();
        const full = table.core!.table;
        if (full.session.finished) break;
        if (full.game.phase === 'finished') {
          players.forEach((p) => p.send({ t: 'ready', game: full.session.games.length }));
          continue;
        }
        const p = full.next.seatPlayers[actorOf(full.game)!]!;
        if (p > 1) continue;
        players[p]!.send({ t: 'act', action: botAction(players[p]!.last()!.table.game, full.next.seatPlayers.indexOf(p) as Seat, 'leicht') });
      }
      expect(session().finished).toBe(true);
    };
    // Vor dem Ende bewirkt der Wunsch nichts.
    till.send({ t: 'more', rounds: 1 });
    expect(session().more).toBeUndefined();
    playToEnd();
    const before = session();
    till.send({ t: 'more', rounds: 99 });
    expect(session().more).toBeUndefined();
    till.send({ t: 'more', rounds: 4 });
    expect(anna.last()!.table.session.more).toEqual({ rounds: 4, yes: [0] });
    till.send({ t: 'more', rounds: 0 });
    expect(session().more).toBeUndefined();
    till.send({ t: 'more', rounds: 4 });
    // Andere Anzahl: neuer Vorschlag, Till muss neu zustimmen.
    anna.send({ t: 'more', rounds: 1 });
    expect(session().finished).toBe(true);
    till.send({ t: 'more', rounds: 1 });
    expect(session().finished).toBe(false);
    expect(session().more).toBeUndefined();
    expect(anna.last()!.table.game.phase).not.toBe('finished');
    playToEnd();
    expect(finished).toHaveLength(2);
    expect(finished[1]!.totals.map((x, p) => Math.round((x + finished[0]!.totals[p]!) * 100) / 100)).toEqual(session().totals);
    expect(finished[1]!.deals).toBeLessThanOrEqual(session().games.length - before.games.length);
  });

  it('wer nicht weiterspielen will und geht, hält die anderen nicht auf', () => {
    const { clock } = fakeClock();
    const table = new SecretTable(clock);
    const till = socket();
    const anna = socket();
    table.connect(till.ws);
    till.send({ t: 'hello', name: 'Till', token: 't' });
    table.connect(anna.ws);
    anna.send({ t: 'hello', name: 'Anna', token: 'a' });
    till.send({ t: 'start', rounds: 1, level: 'leicht' });
    const core = table.core!;
    core.table = { ...core.table, session: { ...core.table.session, finished: true, dealsDone: 4 } };
    till.send({ t: 'more', rounds: 1 });
    expect(core.table.session.finished).toBe(true);
    anna.ws.close();
    expect(core.table.session.finished).toBe(false);
  });
});

describe('Server-Tisch: Anmeldecode', () => {
  it('kommt als erste Nachricht statt in der Adresse und landet beim Teilnehmer', () => {
    const { clock } = fakeClock();
    const table = new SecretTable(clock);
    const toServer: ((t: string) => void)[] = [];
    table.connect({ send: () => {}, close: () => {}, onMessage: (cb) => toServer.push(cb), onClose: () => {} });
    const send = (m: unknown) => toServer.forEach((f) => f(JSON.stringify(m)));
    send({ konto: 'GEHEIM123' });
    send({ data: { t: 'hello', name: 'Till', token: 't' } });
    expect(table.room.accounts()).toEqual(['GEHEIM123']);
  });
});
