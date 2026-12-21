import { describe, expect, it } from 'vitest';
import { BOT_NAMES } from '../src/bot-names';
import { HostRoom, type RoomHandlers } from '../src/net/room';
import { buffered } from '../src/net/transport';
import type { ToClient } from '../src/net/protocol';
import { newOnlineTable } from '../src/useTable';

/** Zwei verbundene Enden im Speicher: was die eine Seite schickt, kommt bei der anderen an. */
function pair() {
  const subsA: ((m: unknown) => void)[] = [];
  const subsB: ((m: unknown) => void)[] = [];
  const closeA: (() => void)[] = [];
  const closeB: (() => void)[] = [];
  const shut = () => [...closeA, ...closeB].forEach((f) => f());
  const host = buffered({ send: (m) => subsB.forEach((f) => f(m)), listen: (cb) => subsA.push(cb), onClose: (cb) => closeA.push(cb), close: shut });
  const guest = buffered({ send: (m) => subsA.forEach((f) => f(m)), listen: (cb) => subsB.push(cb), onClose: (cb) => closeB.push(cb), close: shut });
  const got: ToClient[] = [];
  guest.onMessage((m) => got.push(m as ToClient));
  return { host, guest, got };
}

const handlers = (log: string[]): RoomHandlers => ({
  lobby: (n) => log.push('lobby ' + n.join(',')),
  act: (p, a) => log.push(`act ${p} ${a.type}`),
  ready: (p, g) => log.push(`ready ${p} ${g}`),
  quit: (p, w) => log.push(`quit ${p} ${w}`),
  vote: (p, c) => log.push(`vote ${p} ${c}`),
  withdraw: (p) => log.push(`withdraw ${p}`),
  presence: (p, o) => log.push(`presence ${p} ${o}`),
});

describe('Online: Raum des Gastgebers', () => {
  it('nimmt Mitspieler auf, gibt Plätze und leitet Züge weiter', () => {
    const log: string[] = [];
    const room = new HostRoom('Till', handlers(log));
    const a = pair();
    room.attach(a.host);
    a.guest.send({ t: 'hello', name: 'Anna', token: 'a1' });
    expect(a.got[0]).toEqual({ t: 'welcome', player: 1 });
    expect(log).toContain('lobby Till,Anna');
    const b = pair();
    room.attach(b.host);
    b.guest.send({ t: 'hello', name: 'Anna', token: 'b1' });
    expect(room.names()).toEqual(['Till', 'Anna', 'Anna 2']);
    b.guest.send({ t: 'act', action: { type: 'play', seat: 2, card: 'karo-9-1' } });
    expect(log).toContain('act 2 play');
  });

  it('wer in der Wartephase geht, wird ausgetragen; die anderen rücken nach', () => {
    const room = new HostRoom('Till', handlers([]));
    const a = pair();
    const b = pair();
    room.attach(a.host);
    room.attach(b.host);
    a.guest.send({ t: 'hello', name: 'Anna', token: 'a' });
    b.guest.send({ t: 'hello', name: 'Ben', token: 'b' });
    a.host.close();
    expect(room.names()).toEqual(['Till', 'Ben']);
    expect(b.got).toContainEqual({ t: 'welcome', player: 1 });
  });

  it('nach dem Start: Rückkehr mit demselben Kennzeichen, Fremde werden abgewiesen', () => {
    const log: string[] = [];
    const room = new HostRoom('Till', handlers(log));
    const a = pair();
    room.attach(a.host);
    a.guest.send({ t: 'hello', name: 'Anna', token: 'tok' });
    room.started = true;
    a.host.close();
    expect(log).toContain('presence 1 false');
    const again = pair();
    room.attach(again.host);
    again.guest.send({ t: 'hello', name: 'Anna', token: 'tok' });
    expect(again.got[0]).toEqual({ t: 'welcome', player: 1 });
    expect(log).toContain('presence 1 true');
    const stranger = pair();
    room.attach(stranger.host);
    stranger.guest.send({ t: 'hello', name: 'Zoe', token: 'x' });
    expect(stranger.got[0]).toMatchObject({ t: 'bye' });
  });

  it('höchstens sechs Gäste (sieben am Tisch)', () => {
    const room = new HostRoom('Till', handlers([]));
    const guests = [0, 1, 2, 3, 4, 5, 6].map(() => pair());
    guests.forEach((g, i) => {
      room.attach(g.host);
      g.guest.send({ t: 'hello', name: 'G' + i, token: 't' + i });
    });
    expect(room.names()).toHaveLength(7);
    expect(guests[6]!.got[0]).toMatchObject({ t: 'bye', text: 'Der Tisch ist voll.' });
  });

  it('Online-Tisch: Menschen auf ihren Plätzen, freie Plätze Computer', () => {
    const t = newOnlineTable(['Till', 'Anna'], 1, 5, { levels: ['schwer', 'schwer'] });
    expect(t.session.players.map((p) => [p.name, p.computer])).toEqual([
      ['Till', false],
      ['Anna', false],
      [t.session.players[2]!.name, true],
      [t.session.players[3]!.name, true],
    ]);
    // Computer heißen nach Tieren, verschieden, und nie wie ein Mensch am Tisch.
    expect(BOT_NAMES).toContain(t.session.players[2]!.name);
    expect(t.session.players[2]!.name).not.toBe(t.session.players[3]!.name);
    expect(newOnlineTable(['Till', 'Anna'], 1, 5).session.players[2]!.name).toBe(t.session.players[2]!.name);
    expect(t.session.players[2]!.level).toBe('schwer');
  });
});
