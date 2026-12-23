/// <reference types="@cloudflare/workers-types" />
import { describe, expect, it } from 'vitest';
import { FeedbackStore } from '../../../server/feedback';
import { openSqlite } from '../../../server/sqlite-node';
import worker, { type Env } from '../../../server/worker';

const HOUR = 3_600_000;
/** Montag, 11. Januar 2027, 10 Uhr deutscher Zeit. */
const MONDAY = Date.UTC(2027, 0, 11, 9);
let n = 0;
const msg = (over: Record<string, unknown> = {}) => ({ ref: `ref-${String(++n).padStart(20, '0')}`, device: 'geraet-0000000000001', kind: 'fehler', text: 'Die Karte klemmt', ...over });

describe('Meldungen und Wünsche: Grenze je Spieler', () => {
  it('in der Beta unbegrenzt, und das zählt danach nicht mit', () => {
    const s = new FeedbackStore(openSqlite());
    for (let i = 0; i < 30; i++) expect(s.add(msg(), null, true, MONDAY)).toEqual({ left: null });
    expect(s.add(msg(), null, false, MONDAY)).toEqual({ left: 4 });
  });

  it('danach 5 am Tag, Fehler und Wünsche zusammen; der Tag wechselt um Mitternacht deutscher Zeit', () => {
    const s = new FeedbackStore(openSqlite());
    for (let i = 0; i < 5; i++) s.add(msg({ kind: i % 2 ? 'wunsch' : 'fehler' }), null, false, MONDAY);
    expect(() => s.add(msg(), null, false, MONDAY + 13.9 * HOUR)).toThrow(/Heute/);
    expect(s.add(msg(), null, false, MONDAY + 14.1 * HOUR)).toEqual({ left: 4 });
    expect(s.add(msg({ device: 'geraet-0000000000002' }), null, false, MONDAY)).toEqual({ left: 4 });
  });

  it('danach 15 in der Woche, ab Montag wieder', () => {
    const s = new FeedbackStore(openSqlite());
    for (let i = 0; i < 15; i++) s.add(msg(), null, false, MONDAY + Math.floor(i / 5) * 24 * HOUR);
    expect(() => s.add(msg(), null, false, MONDAY + 3 * 24 * HOUR)).toThrow(/Diese Woche/);
    expect(s.add(msg(), null, false, MONDAY + 7 * 24 * HOUR)).toEqual({ left: 4 });
  });

  it('ein Konto zählt über mehrere Geräte zusammen', () => {
    const s = new FeedbackStore(openSqlite());
    const anna = { id: 'a1', name: 'Anna' };
    for (let i = 0; i < 5; i++) s.add(msg({ device: `geraet-000000000000${i}` }), anna, false, MONDAY);
    expect(() => s.add(msg({ device: 'geraet-0000000000099' }), anna, false, MONDAY)).toThrow(/Heute/);
    expect(s.list(false)[0]!.name).toBe('Anna');
  });

  it('ein zweiter Versuch mit derselben Kennung legt nichts doppelt an', () => {
    const s = new FeedbackStore(openSqlite());
    const m = msg();
    s.add(m, null, false, MONDAY);
    expect(s.add(m, null, false, MONDAY)).toEqual({ left: 4 });
    expect(s.list(false)).toHaveLength(1);
  });

  it('lehnt Leeres und Unsinn ab', () => {
    const s = new FeedbackStore(openSqlite());
    for (const bad of [null, {}, msg({ text: '   ' }), msg({ kind: 'x' }), msg({ device: '' })]) expect(() => s.add(bad, null, true)).toThrow();
    expect(s.list(false)).toHaveLength(0);
  });
});

describe('Meldungen und Wünsche: Worker', () => {
  const setup = (extra: Partial<Env> = {}) => {
    const store = new FeedbackStore(openSqlite());
    const ns = (f: (r: Request) => Promise<Response>) => ({ idFromName: () => 'id', get: () => ({ fetch: (r: Request | string, i?: RequestInit) => f(new Request(r, i)) }) }) as unknown as DurableObjectNamespace;
    const ratings = ns(async (r) => (((await r.json()) as { secret: string }).secret === 'GUT' ? Response.json({ id: 'a1', name: 'Anna' }) : Response.json({ error: 'nein' }, { status: 401 })));
    const env = { FEEDBACK: ns((r) => store.respond(r)), RATINGS: ratings, ROOMS: ratings, ASSETS: { fetch: async () => new Response('asset') } as unknown as Fetcher, ADMIN_KEY: 'chef', ...extra } as Env;
    const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
    const call = (path: string, init: RequestInit = {}) => worker.fetch(new Request('https://dk.test' + path, init), env, ctx);
    const send = (m: unknown, headers = {}) => call('/feedback', { method: 'POST', body: JSON.stringify(m), headers: { origin: 'capacitor://localhost', ...headers } });
    return { store, call, send };
  };
  const form = (o: Record<string, string>) => { const f = new FormData(); Object.entries(o).forEach(([k, v]) => f.set(k, v)); return f; };

  it('ohne Beta-Passwort gilt die Grenze, mit Beta-Passwort nicht', async () => {
    const after = setup();
    for (let i = 0; i < 5; i++) expect((await after.send(msg())).status).toBe(200);
    const no = await after.send(msg());
    expect(no.status).toBe(429);
    expect(no.headers.get('access-control-allow-origin')).toBe('capacitor://localhost');
    expect(((await no.json()) as { error: string }).error).toMatch(/Morgen/);
    const beta = setup({ BETA_PASSWORD: 'pw' });
    expect((await beta.send(msg())).status).toBe(401);
    const cookie = (await beta.call('/beta-login', { method: 'POST', body: form({ pw: 'pw' }) })).headers.get('set-cookie')!.split(';')[0]!;
    for (let i = 0; i < 20; i++) expect((await beta.send(msg(), { cookie })).status).toBe(200);
  });

  it('der Kontoname kommt vom Server, der Anmeldecode wird nicht gespeichert', async () => {
    const { store, send } = setup();
    await send(msg({ konto: 'GUT', name: 'Falsch' }));
    await send(msg({ konto: 'SCHLECHT', name: 'Gast' }));
    expect(store.list(false).map((r) => [r.name, r.account])).toEqual([['Gast', ''], ['Anna', 'a1']]);
    expect(JSON.stringify(store.list(false))).not.toContain('SCHLECHT');
  });

  it('lesen, abhaken und löschen darf nur der Betreiber; Text erscheint maskiert', async () => {
    const { store, call, send } = setup();
    await send(msg({ text: '<script>alert(1)</script>' }));
    expect(await (await call('/feedback')).text()).toContain('Admin-Schlüssel');
    await call('/feedback/status', { method: 'POST', body: form({ id: '1', status: 'loeschen' }) });
    expect(store.counts()).toEqual({ open: 1, done: 0 });
    const login = await call('/admin-login', { method: 'POST', body: form({ pw: 'chef' }), headers: { referer: 'https://dk.test/feedback' } });
    expect(login.headers.get('location')).toBe('/feedback');
    const cookie = login.headers.get('set-cookie')!.split(';')[0]!;
    const page = await (await call('/feedback', { headers: { cookie } })).text();
    expect(page).toContain('&lt;script&gt;alert(1)');
    expect(page).not.toContain('<script>');
    const status = (s: string) => call('/feedback/status', { method: 'POST', headers: { cookie }, body: form({ id: '1', status: s }) });
    expect((await status('erledigt')).status).toBe(303);
    expect(store.counts()).toEqual({ open: 0, done: 1 });
    await status('loeschen');
    expect(store.counts()).toEqual({ open: 0, done: 0 });
  });
});
