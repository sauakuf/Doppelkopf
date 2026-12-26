// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../src/notify', async (orig) => ({ ...(await orig<typeof import('../src/notify')>()), playReminderSound: vi.fn() }));
import { useLobbySound } from '../src/hooks';
import { playReminderSound } from '../src/notify';
import { DEFAULT_PREFS } from '../src/prefs';
import { PrefsCtx } from '../src/prefs-context';
import { OnlineClient, OnlineHost } from '../src/components/OnlineGame';
import { SkatOnlineHost } from '../src/games/skat/SkatOnline';
import { BauernOnlineHost } from '../src/games/skat/BauernOnline';
import { HostRoom } from '../src/net/room';
import { buffered } from '../src/net/transport';

const play = vi.mocked(playReminderSound);
type Game = Parameters<typeof useLobbySound>[1];
let root: Root;
beforeEach(() => {
  play.mockClear();
  root = createRoot(document.createElement('div'));
});
afterEach(() => act(() => root.unmount()));

const people = (n: number) => Array.from({ length: n }, (_, i) => `P${i}`);
function Probe({ n, game, waiting }: { n: number; game: Game; waiting: boolean }) {
  useLobbySound(people(n), game, waiting);
  return null;
}
/** Zeigt nacheinander so viele Leute im Raum und liefert, nach welchen Schritten es geklingelt hat. */
function rings(game: Game, counts: number[], waiting = true) {
  return counts.map((n) => {
    play.mockClear();
    act(() => root.render(<Probe n={n} game={game} waiting={waiting} />));
    return play.mock.calls.length;
  });
}

describe('Ton im Warteraum', () => {
  it('klingelt ab der Mindestzahl des Spiels und bei jedem weiteren', () => {
    expect(rings('doppelkopf', [1, 2, 3, 4, 5, 6])).toEqual([0, 0, 0, 1, 1, 1]);
  });
  it('Skat ab drei', () => expect(rings('skat', [1, 2, 3, 4])).toEqual([0, 0, 1, 1]));
  it('Bauernskat ab zwei', () => expect(rings('bauernskat', [1, 2])).toEqual([0, 1]));
  it('Mau-Mau ab zwei', () => expect(rings('maumau', [1, 2, 3])).toEqual([0, 1, 1]));
  it('Schwimmen ab zwei', () => expect(rings('schwimmen', [1, 2, 3])).toEqual([0, 1, 1]));
  it('Rommé ab zwei', () => expect(rings('romme', [1, 2, 3])).toEqual([0, 1, 1]));
  it('Dog ab zwei', () => expect(rings('dog', [1, 2, 3])).toEqual([0, 1, 1]));
  it('nicht, wenn jemand geht, aber wieder, wenn der Platz neu besetzt wird', () => {
    expect(rings('doppelkopf', [3, 4, 3, 4])).toEqual([0, 1, 0, 1]);
  });
  it('nicht für den, der selbst gerade beitritt', () => expect(rings('doppelkopf', [0, 4, 5])).toEqual([0, 0, 1]));
  it('nicht mehr, sobald das Spiel läuft', () => expect(rings('doppelkopf', [3, 4], false)).toEqual([0, 0]));
  it('nimmt das eingestellte Signal', () => {
    const show = (n: number) => act(() => root.render(<PrefsCtx.Provider value={{ ...DEFAULT_PREFS, reminderSound: 'ding' }}><Probe n={n} game="skat" waiting /></PrefsCtx.Provider>));
    show(2);
    show(3);
    expect(play.mock.calls).toEqual([['ding']]);
  });
});

/** Zwei verbundene Enden im Speicher (Gastgeber-Seite und Mitspieler-Seite). */
function pair() {
  const toGuest: ((m: unknown) => void)[] = [];
  const toHost: ((m: unknown) => void)[] = [];
  const atHost = buffered({ send: (m) => toGuest.forEach((f) => f(m)), listen: (cb) => toHost.push(cb), onClose() {}, close() {} });
  const guest = buffered({ send: (m) => toHost.forEach((f) => f(m)), listen: (cb) => toGuest.push(cb), onClose() {}, close() {} });
  return { atHost, guest };
}
const cfg = { way: 'p2p', serverUrl: '' } as const;
function joinRoom(room: HostRoom, name: string) {
  const { atHost, guest } = pair();
  act(() => {
    room.attach(atHost);
    guest.send({ t: 'hello', name, token: name });
  });
  return guest;
}

describe('Benachrichtigungen für den Gastgeber selbst', () => {
  for (const [title, Host, game] of [['Doppelkopf', OnlineHost, undefined], ['Skat', SkatOnlineHost, 'skat'], ['Bauernskat', BauernOnlineHost, 'bauernskat']] as const)
    it(`${title}: Der Raum weiß, ob Meldungen an sind und die Seite im Hintergrund liegt`, () => {
      localStorage.setItem('doppelkopf.push.v1', JSON.stringify({ on: true }));
      const room = new HostRoom('Till', {}, game ? { game } : {});
      const s = { kind: 'host', room, endpoint: { onError() {}, close() {} }, code: 'ABCDEF', cfg, game } as never;
      act(() => root.render(<Host s={s} prefs={DEFAULT_PREFS} paused={false} menu={null} onLeave={() => {}} />));
      expect(room.players[0]).toMatchObject({ nudge: true, away: false });
      localStorage.clear();
    });
});

describe('Ton in den echten Warteräumen', () => {
  for (const [title, game, silent] of [['Doppelkopf', undefined, 2], ['Skat', 'skat', 1]] as const)
    it(`Gastgeber ${title}`, () => {
      const room = new HostRoom('Till', {}, game ? { game, maxPlayers: 5 } : {});
      const s = { kind: 'host', room, endpoint: { onError() {}, close() {} }, code: 'ABCDEF', cfg, game } as never;
      act(() => root.render(game ? <SkatOnlineHost s={s} onLeave={() => {}} /> : <OnlineHost s={s} prefs={DEFAULT_PREFS} paused={false} menu={null} onLeave={() => {}} />));
      for (let i = 0; i < silent; i++) joinRoom(room, `Gast ${i}`);
      expect(play).toHaveBeenCalledTimes(0);
      joinRoom(room, 'Anna');
      expect(play).toHaveBeenCalledTimes(1);
      joinRoom(room, 'Ben');
      expect(play).toHaveBeenCalledTimes(2);
    });

  it('Gastgeber Bauernskat: schon beim ersten Gegner', () => {
    const room = new HostRoom('Till', {}, { game: 'bauernskat', maxPlayers: 2 });
    const s = { kind: 'host', room, endpoint: { onError() {}, close() {} }, code: 'ABCDEF', cfg, game: 'bauernskat' } as never;
    act(() => root.render(<BauernOnlineHost s={s} onLeave={() => {}} />));
    expect(play).toHaveBeenCalledTimes(0);
    joinRoom(room, 'Anna');
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('wartender Mitspieler am Skat-Tisch', () => {
    const room = new HostRoom('Till', {}, { game: 'skat', maxPlayers: 5 });
    const link = joinRoom(room, 'Anna');
    const s = { kind: 'client', link, code: 'ABCDEF', cfg } as never;
    act(() => root.render(<OnlineClient s={s} prefs={DEFAULT_PREFS} paused={false} menu={null} onLeave={() => {}} />));
    expect(play).toHaveBeenCalledTimes(0);
    joinRoom(room, 'Ben');
    expect(play).toHaveBeenCalledTimes(1);
  });
});
