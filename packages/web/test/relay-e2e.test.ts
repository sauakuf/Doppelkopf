import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startDevServer } from '../../../server/dev-server';
import { type Link, type NetConfig, joinHost, openHost } from '../src/net/transport';

/**
 * Ende zu Ende über echte WebSockets: Gastgeber und Mitspieler mit dem Code der App (transport.ts) am
 * Testserver, der dieselbe Weiterleitung (relay.ts) wie der Cloudflare-Worker nutzt.
 */
let server: Awaited<ReturnType<typeof startDevServer>>;
let cfg: NetConfig;
beforeAll(async () => {
  server = await startDevServer(0);
  cfg = { way: 'server', serverUrl: `http://127.0.0.1:${server.port}` };
});
afterAll(() => server.close());

const next = <T>(subscribe: (cb: (v: T) => void) => void, ms = 3000) =>
  new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Zeitüberschreitung')), ms);
    subscribe((v) => {
      clearTimeout(t);
      resolve(v);
    });
  });

describe('Weiterleitung Ende zu Ende (Testserver = Worker-Logik)', () => {
  it('Gastgeber und Mitspieler tauschen Nachrichten aus; Gehen wird gemeldet', async () => {
    const host = await openHost(cfg, 'EZE001');
    const linked = next<Link>((cb) => host.onLink(cb));
    const guest = await joinHost(cfg, 'EZE001');
    const atHost = await linked;
    const hello = next<unknown>((cb) => atHost.onMessage(cb));
    guest.send({ t: 'hello', name: 'Anna' });
    expect(await hello).toEqual({ t: 'hello', name: 'Anna' });
    const back = next<unknown>((cb) => guest.onMessage(cb));
    atHost.send({ t: 'welcome', player: 1 });
    expect(await back).toEqual({ t: 'welcome', player: 1 });
    const left = next<void>((cb) => atHost.onClose(() => cb()));
    guest.close();
    await left;
    host.close();
  });

  it('Gastgeber erneuert seine Verbindung, ohne dass Mitspieler getrennt werden', async () => {
    const host = await openHost(cfg, 'EZE005');
    const errors: string[] = [];
    host.onError((t) => errors.push(t));
    let resumed = 0;
    host.onResume!(() => resumed++);
    const linked = next<Link>((cb) => host.onLink(cb));
    const guest = await joinHost(cfg, 'EZE005');
    const atHost = await linked;
    let left = false;
    atHost.onClose(() => (left = true));
    guest.onClose(() => (left = true));
    expect(await host.refresh!()).toBe(true);
    expect(resumed).toBe(1);
    const there = next<unknown>((cb) => atHost.onMessage(cb));
    guest.send('hin');
    expect(await there).toBe('hin');
    const back = next<unknown>((cb) => guest.onMessage(cb));
    atHost.send('her');
    expect(await back).toBe('her');
    await new Promise((r) => setTimeout(r, 200));
    expect(left).toBe(false);
    expect(errors).toEqual([]);
    guest.close();
    host.close();
  });

  it('ohne offenen Tisch und bei vergebenem Code klare Fehlermeldungen', async () => {
    await expect(joinHost(cfg, 'EZE002')).rejects.toThrow('Unter diesem Code ist kein Tisch offen.');
    const host = await openHost(cfg, 'EZE003');
    const errors: string[] = [];
    const second = await openHost(cfg, 'EZE003');
    second.onError((t) => errors.push(t));
    await new Promise((r) => setTimeout(r, 300));
    expect(errors).toContain('Dieser Spielcode ist schon vergeben.');
    second.close();
    host.close();
  });

  it('Server-Tisch: Beitreten und Begrüßung über echte Verbindung', async () => {
    const till = await joinHost(cfg, 'EZE004', true);
    const welcome = next<unknown>((cb) => till.onMessage(cb));
    till.send({ t: 'hello', name: 'Till', token: 't' });
    expect(await welcome).toEqual({ t: 'welcome', player: 0 });
    till.close();
  });
});
