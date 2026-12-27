// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Chat, ChatContext } from '../src/components/Chat';
import { HostRoom } from '../src/net/room';
import { reconnecting } from '../src/net/reconnect';
import { buffered } from '../src/net/transport';
import { CHAT_WAIT_MS, type ClientStatus, useClientConnection } from '../src/net/useClientGame';
import { newOnlineTable } from '../src/table-logic';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom kann nicht scrollen.
Element.prototype.scrollTo = () => {};

const table = newOnlineTable(['Till', 'Anna'], 1, 12345);

/** Leitung zum Tisch: `up` schaltet die Richtung zum Tisch stumm, `shut` trennt sie. */
function line(room: HostRoom) {
  const toGuest: ((m: unknown) => void)[] = [];
  const toHost: ((m: unknown) => void)[] = [];
  const closers: (() => void)[] = [];
  const at = { dead: false, shut: () => closers.splice(0).forEach((f) => f()) };
  room.attach(buffered({ send: (m) => toGuest.forEach((f) => f(m)), listen: (cb) => toHost.push(cb), onClose: (cb) => closers.push(cb), close: at.shut }));
  const guest = buffered({ send: (m) => !at.dead && toHost.forEach((f) => f(m)), listen: (cb) => toGuest.push(cb), onClose: (cb) => closers.push(cb), close: at.shut });
  return { at, guest };
}

let root: Root | null = null;
beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  vi.useRealTimers();
});

/** Till und Anna am Server-Tisch; auf dem Schirm ist Tills Chat. */
function seated() {
  let room = new HostRoom('', {}, { remoteHost: true });
  let cur = line(room);
  const link = reconnecting(cur.guest, async () => (cur = line(room)).guest, { t: 'hello', name: 'Till', token: 'till' });
  const anna = line(room).guest;
  anna.send({ t: 'hello', name: 'Anna', token: 'anna' });
  room.started = true;
  const out: { st?: ClientStatus } = {};
  const View = () => {
    const [draft, setDraft] = useState('');
    const st = (out.st = useClientConnection(link));
    return (
      <ChatContext.Provider value={{ lines: st.chat ?? [], me: st.player ?? 0, pending: st.chatPending, send: st.sendChat }}>
        <Chat table={table} draft={draft} onDraft={setDraft} />
      </ChatContext.Provider>
    );
  };
  const el = document.createElement('div');
  root = createRoot(el);
  act(() => root!.render(<View />));
  return {
    el,
    anna,
    line: () => cur.at,
    room: () => room,
    say: (t: string) => act(() => out.st!.sendChat!(t)),
    shown: () => [...el.querySelectorAll('.chat li')].map((l) => l.textContent),
    wait: (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms)),
    /** Neustart nach einem Update des Servers: gleicher Tisch, leerer Arbeitsspeicher, alle verbinden sich neu. */
    restart: () => {
      const saved = JSON.parse(JSON.stringify(room.snapshot()));
      room = new HostRoom('', {}, { remoteHost: true });
      room.restore(saved);
      cur.at.shut();
    },
  };
}

describe('Chat kommt an', () => {
  it('auch nach einem Neustart des Servers', async () => {
    const t = seated();
    t.say('eins');
    t.say('zwei');
    await t.wait(1000);
    act(() => t.restart());
    await t.wait(1000);
    t.say('drei');
    expect(t.shown()).toEqual(['Du eins', 'Du zwei', 'Du drei']);
  });

  it('nach einer Unterbrechung: Die Nachricht bleibt sichtbar und geht genau einmal hinaus', async () => {
    const t = seated();
    act(() => t.line().shut());
    t.say('Hallo');
    expect(t.shown()).toEqual(['Du Hallo wird gesendet …']);
    await t.wait(1000);
    expect(t.shown()).toEqual(['Du Hallo']);
    expect(t.room().chatLines().map((l) => l.text)).toEqual(['Hallo']);
  });

  it('bei toter Verbindung, die niemand bemerkt hat, wird neu verbunden und nachgeschickt', async () => {
    const t = seated();
    t.line().dead = true;
    t.say('Hallo');
    await t.wait(10_000);
    expect(t.shown()).toEqual(['Du Hallo']);
    expect(t.room().chatLines()).toHaveLength(1);
  });

  it('noch einmal geschickt steht sie nur einmal da, bei zu vielen auf einmal geht keine verloren', async () => {
    const t = seated();
    for (let i = 0; i < 7; i++) t.say(`x${i}`);
    expect(t.room().chatLines()).toHaveLength(5);
    expect(t.shown().slice(5)).toEqual(['Du x5 wird gesendet …', 'Du x6 wird gesendet …']);
    await t.wait(CHAT_WAIT_MS + 100);
    expect(t.shown().slice(5)[0]).toContain('nicht angekommen');
    act(() => t.el.querySelector<HTMLButtonElement>('.chat li button')!.click());
    await t.wait(100);
    expect(t.room().chatLines().map((l) => l.text)).toContain('x5');
    expect(new Set(t.room().chatLines().map((l) => l.text)).size).toBe(t.room().chatLines().length);
  });

  it('ein älterer Gastgeber ohne Kennzeichen bestätigt über den Text', () => {
    const t = seated();
    t.line().dead = true;
    t.say('Hallo');
    act(() => t.room().players[0]!.link!.send({ t: 'chat', lines: [{ id: 1, player: 0, text: 'Hallo' }] }));
    expect(t.shown()).toEqual(['Du Hallo']);
  });
});
