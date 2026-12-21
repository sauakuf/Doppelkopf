// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { type GameAction, cardId, legalReservations } from '@doppelkopf/engine';
import { HostRoom } from '../src/net/room';
import { buffered, type Link } from '../src/net/transport';
import { useHostGame } from '../src/net/useHostGame';
import { type ClientStatus, useClientConnection, useClientControl } from '../src/net/useClientGame';
import type { TableControl } from '../src/useTable';
import { actorOf, newOnlineTable } from '../src/table-logic';
import type { LinkState } from '../src/net/reconnect';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Zwei verbundene Enden im Speicher (Gastgeber-Seite und Mitspieler-Seite). */
function pair() {
  const toGuest: ((m: unknown) => void)[] = [];
  const toHost: ((m: unknown) => void)[] = [];
  const closers: (() => void)[] = [];
  const shut = () => closers.splice(0).forEach((f) => f());
  const atHost = buffered({ send: (m) => toGuest.forEach((f) => f(m)), listen: (cb) => toHost.push(cb), onClose: (cb) => closers.push(cb), close: shut });
  const guest = buffered({ send: (m) => toHost.forEach((f) => f(m)), listen: (cb) => toGuest.push(cb), onClose: (cb) => closers.push(cb), close: shut });
  return { atHost, guest, shut };
}

const roots: Root[] = [];
afterEach(() => {
  act(() => roots.splice(0).forEach((r) => r.unmount()));
});
function mount(el: React.ReactElement) {
  const root = createRoot(document.createElement('div'));
  roots.push(root);
  act(() => root.render(el));
}

interface Out {
  host?: TableControl;
  client?: ClientStatus;
  clientCtl?: TableControl;
}

function HostView({ room, out }: { room: HostRoom; out: Out }) {
  out.host = useHostGame(room, () => newOnlineTable(['Till', 'Anna'], 1, 12345, { levels: ['leicht', 'leicht'] }), { blockMs: 0, paused: true });
  return null;
}
function ClientView({ link, out }: { link: Link; out: Out }) {
  const st = useClientConnection(link);
  out.client = st;
  return st.table && st.player !== null ? <ClientCtl link={link} st={st as ClientStatus & { table: NonNullable<ClientStatus['table']>; player: number }} out={out} /> : null;
}
function ClientCtl({ link, st, out }: { link: Link; st: ClientStatus & { table: NonNullable<ClientStatus['table']>; player: number }; out: Out }) {
  out.clientCtl = useClientControl(link, st);
  return null;
}

/** Gastgeber Till, Mitspielerin Anna, zwei Computer; der Tisch ist pausiert, damit nur der Test zieht. */
function setup() {
  const room = new HostRoom('Till', { lobby() {}, act() {}, ready() {}, quit() {}, vote() {}, withdraw() {}, presence() {} });
  const { atHost, guest, shut } = pair();
  room.attach(atHost);
  guest.send({ t: 'hello', name: 'Anna', token: 'anna' });
  room.started = true;
  const out: Out = {};
  mount(<HostView room={room} out={out} />);
  mount(<ClientView link={guest} out={out} />);
  return { room, out, shut };
}

describe('Online in der Oberfläche (useHostGame, useClientGame)', () => {
  it('Mitspielerin sieht den Tisch mit ihren eigenen Karten, fremde sind verdeckt', () => {
    const { out } = setup();
    const host = out.host!.table;
    const st = out.client!;
    expect(st.player).toBe(1);
    expect(st.table).not.toBeNull();
    const mySeat = host.next.seatPlayers.indexOf(1);
    expect(st.table!.human).toBe(mySeat);
    expect(st.table!.game.hands[mySeat]!.map(cardId)).toEqual(host.game.hands[mySeat]!.map(cardId));
    const other = (mySeat + 1) % 4;
    expect(st.table!.game.hands[other]!.map(cardId)).not.toEqual(host.game.hands[other]!.map(cardId));
  });

  it('Züge der Mitspielerin kommen beim Gastgeber an, Züge für fremde Plätze nicht', () => {
    const { out } = setup();
    const t = out.host!.table;
    const annaSeat = t.next.seatPlayers.indexOf(1);
    // Fremden Platz spielen wollen: wird verworfen.
    const otherSeat = (annaSeat + 1) % 4;
    act(() => out.clientCtl!.act({ type: 'declare', seat: otherSeat as 0, reservation: legalReservations(t.game, otherSeat as 0)[0]! } as GameAction));
    expect(out.host!.table.game.actions.length).toBe(t.game.actions.length);
    // Ist Anna dran, kommt ihr Vorbehalt an.
    for (let i = 0; i < 8 && actorOf(out.host!.table.game) !== annaSeat; i++) {
      const g = out.host!.table.game;
      const s = actorOf(g)!;
      act(() => out.host!.actRemote({ type: 'declare', seat: s, reservation: legalReservations(g, s).find((r) => r.type === 'gesund') ?? legalReservations(g, s)[0]! } as GameAction));
    }
    expect(actorOf(out.host!.table.game)).toBe(annaSeat);
    const before = out.host!.table.game.actions.length;
    const g = out.client!.table!.game;
    act(() => out.clientCtl!.act({ type: 'declare', seat: annaSeat as 0, reservation: legalReservations(g, annaSeat as 0).find((r) => r.type === 'gesund')! } as GameAction));
    expect(out.host!.table.game.actions.length).toBe(before + 1);
    expect(out.client!.table!.game.actions.length).toBe(before + 1);
  });

  it('„Weiter“ und Aufhören-Wunsch gehen an den Gastgeber und zeigen, auf wen gewartet wird', () => {
    const { out, room } = setup();
    act(() => out.clientCtl!.toggleQuitRequest());
    expect(out.host!.table.session.quitRequested?.[1]).toBe(true);
    expect(room.isOnline(1)).toBe(true);
  });

  it('„Doch weiterspielen“ gilt erst, wenn Gastgeber und Mitspielerin zustimmen', () => {
    const { out } = setup();
    act(() => out.host!.update((t) => ({ ...t, session: { ...t.session, finished: true, dealsDone: 4 } })));
    act(() => out.clientCtl!.more(4));
    expect(out.host!.table.session.more).toEqual({ rounds: 4, yes: [1] });
    expect(out.client!.table!.session.finished).toBe(true);
    act(() => out.host!.more(4));
    expect(out.host!.table.session.finished).toBe(false);
    expect(out.client!.table!.session.finished).toBe(false);
    expect(out.client!.table!.session.settings.rounds).toBe(5);
  });

  it('Verbindungsabbruch: Mitspielerin sieht „neu verbinden“ bzw. das Ende, der Gastgeber hält ihren Platz', () => {
    const room = new HostRoom('Till', { lobby() {}, act() {}, ready() {}, quit() {}, vote() {}, withdraw() {}, presence() {} });
    const { atHost, guest, shut } = pair();
    const status: ((s: LinkState) => void)[] = [];
    const live = Object.assign(guest, { onStatus: (cb: (s: LinkState) => void) => status.push(cb), retryNow: () => {} });
    room.attach(atHost);
    guest.send({ t: 'hello', name: 'Anna', token: 'anna' });
    room.started = true;
    const out: Out = {};
    mount(<HostView room={room} out={out} />);
    mount(<ClientView link={live} out={out} />);
    act(() => status.forEach((f) => f('reconnecting')));
    expect(out.client!.reconnecting).toBe(true);
    act(() => shut());
    expect(out.client!.closed).toMatch(/abgebrochen/);
    expect(room.isOnline(1)).toBe(false);
    // Platz bleibt (kein Computer ohne Abstimmung).
    expect(out.host!.table.session.players[1]!.computer).toBeFalsy();
  });
});
