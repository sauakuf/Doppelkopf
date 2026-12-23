import { describe, expect, it } from 'vitest';
import { simpleBotAction } from '@doppelkopf/engine';
import { HostCore } from '../src/net/host-core';
import type { HostRoom } from '../src/net/room';
import { actorOf, isComputerSeat, newOnlineTable, onlineRules } from '../src/table-logic';

function fakeClock() {
  let now = 0;
  const timers: { fn: () => void; at: number; ms: number }[] = [];
  const seen: number[] = [];
  return {
    seen,
    clock: { set: (fn: () => void, ms: number) => (seen.push(ms), timers.push({ fn, at: now + ms, ms })), clear: () => timers.splice(0), now: () => now },
    timers,
    /** Löst Wecker aus, bis keiner mehr da ist (oder `max` erreicht ist). */
    flush(max = 2000) {
      for (let i = 0; i < max && timers.length; i++) {
        timers.sort((a, b) => a.at - b.at);
        const t = timers.shift()!;
        now = Math.max(now, t.at);
        t.fn();
      }
    },
  };
}

const room = (names: string[]) => ({ names: () => names, setHandlers: () => {}, sendState: () => {}, dealt: () => false, isOnline: () => true, started: true }) as unknown as HostRoom;

describe('Zeitlimit je Zug (Server-Tisch)', () => {
  it('mit zwei Menschen zieht nach Ablauf ein Computer für den Säumigen, das Spiel läuft durch', () => {
    const { clock, flush, seen } = fakeClock();
    const core = new HostCore(room(['A', 'B']), newOnlineTable(['A', 'B'], 1, 5, { rules: onlineRules([], 30) }), clock);
    flush();
    expect(core.table.game.phase).toBe('finished');
    expect(seen.filter((ms) => ms === 30000).length).toBeGreaterThan(10);
  });

  it('allein gegen Computer gibt es kein Zeitlimit', () => {
    const { clock, flush } = fakeClock();
    const core = new HostCore(room(['A']), newOnlineTable(['A'], 1, 5, { rules: onlineRules([], 30) }), clock);
    flush();
    const t = core.table;
    expect(t.game.phase).not.toBe('finished');
    expect(isComputerSeat(t, actorOf(t.game)!)).toBe(false);
  });

  it('ohne Zeitlimit wartet der Tisch auf den Menschen', () => {
    const { clock, flush } = fakeClock();
    const core = new HostCore(room(['A', 'B']), newOnlineTable(['A', 'B'], 1, 5, { rules: onlineRules([], 0) }), clock);
    flush();
    expect(isComputerSeat(core.table, actorOf(core.table.game)!)).toBe(false);
  });

  it('ungültige Zeitlimits werden auf „aus“ gesetzt', () => {
    expect(onlineRules([], 45).moveTimeSec).toBe(0);
    expect(onlineRules([], 60).moveTimeSec).toBe(60);
  });
});

describe('Aufhören nach dem Spiel (Server-Tisch)', () => {
  it('alle wollen aufhören, zwei hatten schon „weiter“ gedrückt: Es kommt zur Abstimmung', () => {
    const { clock, flush } = fakeClock();
    let h: Record<string, (...a: unknown[]) => void> = {};
    const r = { names: () => ['A', 'B', 'C', 'D'], setHandlers: (x: typeof h) => (h = x), sendState: () => {}, dealt: () => false, isOnline: () => true, started: true } as unknown as HostRoom;
    const core = new HostCore(r, newOnlineTable(['A', 'B', 'C', 'D'], 1, 5, { rules: onlineRules([], 30) }), clock);
    flush();
    expect(core.table.game.phase).toBe('finished');
    const games = core.table.session.games.length;
    h.ready!(0, games);
    h.ready!(1, games);
    for (const p of [0, 1, 2, 3]) h.quit!(p, true);
    expect(core.table.pendingVote).toBe(true);
    for (const p of [0, 1, 2, 3]) h.vote!(p, 'sofort');
    expect(core.table.session.finished).toBe(true);
  });
});


describe('Verbindung verloren (Server-Tisch)', () => {
  it('der Tisch wartet; erst nach der Abstimmung zieht ein Computer, bei Rückkehr wieder der Spieler', () => {
    const { clock, flush } = fakeClock();
    let h: Parameters<HostRoom['setHandlers']>[0] | null = null;
    const online = [true, true];
    const r = { names: () => ['A', 'B'], setHandlers: (x: typeof h) => (h = x), sendState: () => {}, dealt: () => false, isOnline: (i: number) => online[i] ?? true, started: true } as unknown as HostRoom;
    const core = new HostCore(r, newOnlineTable(['A', 'B'], 1, 5), clock);
    online[1] = false;
    h!.presence!(1, false);
    expect(core.table.session.players[1]!.computer).toBeFalsy();
    h!.replace!(1);
    expect(core.table.session.players[1]!.computer).toBe(true);
    online[1] = true;
    h!.presence!(1, true);
    expect(core.table.session.players[1]!.computer).toBe(false);
    flush(5);
  });
});

describe('Kurz weg (Server-Tisch)', () => {
  it('der Computer spielt für den Vertretenen, eigene Züge werden solange verworfen; danach zieht er wieder selbst', () => {
    const { clock, flush } = fakeClock();
    let h: Parameters<HostRoom['setHandlers']>[0] | null = null;
    const r = { names: () => ['A', 'B'], setHandlers: (x: typeof h) => (h = x), sendState: () => {}, dealt: () => false, isOnline: () => true, started: true } as unknown as HostRoom;
    const core = new HostCore(r, newOnlineTable(['A', 'B'], 1, 5), clock);
    flush();
    const before = core.table.game;
    const seat = actorOf(before)!;
    const p = core.table.next.seatPlayers[seat]!;
    expect(isComputerSeat(core.table, seat)).toBe(false);
    h!.replace!(p);
    h!.act!(p, simpleBotAction(before, seat)!);
    expect(core.table.game.reservations).toEqual(before.reservations);
    expect(core.table.game.tricks).toEqual(before.tricks);
    flush();
    // Der Computer hat für ihn gezogen; jetzt wartet der Tisch auf den anderen Menschen (oder das Spiel ist aus).
    const now = actorOf(core.table.game);
    expect(now === null || core.table.next.seatPlayers[now] !== p).toBe(true);
    h!.presence!(p, true);
    expect(core.table.session.players[p]!.computer).toBe(false);
  });
});
