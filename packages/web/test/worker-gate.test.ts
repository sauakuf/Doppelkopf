/// <reference types="@cloudflare/workers-types" />
import { describe, expect, it } from 'vitest';
import worker, { type Env } from '../../../server/worker';
import { betaToken } from '../src/beta';

/** Durable-Object-Attrappe: antwortet mit festem Text und merkt sich die Anfragen. */
function ns(body = 'ok') {
  const seen: string[] = [];
  const stub = { fetch: async (r: Request | string) => (seen.push(typeof r === 'string' ? r : r.url), new Response(body === 'days' ? JSON.stringify({ days: [{ day: '2026-12-17', counts: {} }], totals: {} }) : body)) };
  return { seen, ns: { idFromName: () => 'id', get: () => stub } as unknown as DurableObjectNamespace };
}
const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
const base = (extra: Partial<Env> = {}): Env => ({ ROOMS: ns().ns, RATINGS: ns().ns, ERRORS: ns('[]').ns, STATS: ns('days').ns, ASSETS: { fetch: async () => new Response('asset') } as unknown as Fetcher, ...extra });
const call = (env: Env, path: string, init: RequestInit = {}) => worker.fetch(new Request('https://dk.test' + path, init), env, ctx);

describe('Worker: Zugang, Übersichten, Begrenzung', () => {
  it('Übersichten ohne ADMIN_KEY gesperrt, mit Schlüssel per Anmeldung offen', async () => {
    expect((await call(base(), '/stats')).status).toBe(403);
    expect((await call(base(), '/errors')).status).toBe(403);
    const env = base({ ADMIN_KEY: 'chef' });
    const page = await call(env, '/stats', { headers: { accept: 'text/html' } });
    expect(await page.text()).toContain('Admin-Schlüssel');
    const form = (pw: string) => { const f = new FormData(); f.set('pw', pw); return f; };
    expect((await call(env, '/admin-login', { method: 'POST', body: form('falsch') })).status).toBe(401);
    const ok = await call(env, '/admin-login', { method: 'POST', body: form('chef') });
    expect(ok.status).toBe(303);
    const cookie = ok.headers.get('set-cookie')!.split(';')[0]!;
    const errs = await call(env, '/errors', { headers: { cookie } });
    expect(errs.status).toBe(200);
    expect(errs.headers.get('access-control-allow-origin')).toBeNull();
    expect((await call(env, '/stats', { headers: { cookie } })).status).toBe(200);
  });

  it('Fehler melden geht weiter mit CORS, auch ohne Admin', async () => {
    const r = await call(base(), '/errors', { method: 'POST', body: '{"message":"x"}', headers: { origin: 'capacitor://localhost' } });
    expect(r.status).toBe(200);
    expect(r.headers.get('access-control-allow-origin')).toBe('capacitor://localhost');
  });

  it('Beta: Prüfwert ?k= und altes ?key= gelten, Vorabanfragen gehen durch', async () => {
    const env = base({ BETA_PASSWORD: 'pw' });
    expect((await call(env, '/server-info')).status).toBe(401);
    expect((await call(env, `/server-info?k=${await betaToken('pw')}`)).status).toBe(200);
    expect((await call(env, `/server-info?k=${await betaToken('nein')}`)).status).toBe(401);
    expect((await call(env, '/server-info?key=pw')).status).toBe(200);
    expect((await call(env, '/liga/konto', { method: 'OPTIONS' })).status).toBe(200);
  });

  it('Beta: Nach dem Passwort geht es zurück an den verlinkten Tisch, nie auf fremde Seiten', async () => {
    const env = base({ BETA_PASSWORD: 'pw' });
    const page = await call(env, '/?tisch=ABC234&weg=direkt', { headers: { accept: 'text/html' } });
    expect(await page.text()).toContain('name="next" value="/?tisch=ABC234&amp;weg=direkt"');
    const login = (pw: string, next: string) => { const f = new FormData(); f.set('pw', pw); f.set('next', next); return call(env, '/beta-login', { method: 'POST', body: f }); };
    expect(await (await login('falsch', '/?tisch=ABC234')).text()).toContain('value="/?tisch=ABC234"');
    expect((await login('pw', '/?tisch=ABC234')).headers.get('location')).toBe('/?tisch=ABC234');
    for (const evil of ['//evil.dev/?x=1', 'https://evil.dev', '/?a="><script>', '']) expect((await login('pw', evil)).headers.get('location')).toBe('/');
  });

  it('Datenschutz und Kontolöschung sind ohne Beta-Passwort offen, sonst nichts', async () => {
    const ratings = ns('{"ok":true,"name":"Till"}');
    const env = base({ BETA_PASSWORD: 'pw', RATINGS: ratings.ns });
    for (const [path, text] of [['/datenschutz', 'Verantwortlicher'], ['/konto-loeschen', 'Anmeldecode']]) {
      const r = await call(env, path!, { headers: { accept: 'text/html' } });
      expect(r.status).toBe(200);
      expect(await r.text()).toContain(text);
    }
    const done = await call(env, '/konto-loeschen', { method: 'POST', body: new URLSearchParams({ code: 'ABCDEFGHJKLM', sicher: 'ja' }) });
    expect(await done.text()).toContain('Konto gelöscht');
    expect(ratings.seen).toEqual(['https://ratings/liga/konto-loeschen']);
    expect((await call(env, '/liga/konto-loeschen', { method: 'POST', body: '{}' })).status).toBe(401);
  });

  it('begrenzt je IP-Adresse, Lesen von Seiten zählt nicht', async () => {
    let n = 0;
    const lim = { limit: async () => ({ success: ++n <= 2 }) } as unknown as RateLimit;
    const env = base({ LIMITER: lim });
    const post = () => call(env, '/stats', { method: 'POST', body: '{}', headers: { 'cf-connecting-ip': '1.2.3.4' } });
    expect((await post()).status).toBe(200);
    expect((await post()).status).toBe(200);
    expect((await post()).status).toBe(429);
    expect((await call(env, '/index.html')).status).toBe(200);
  });
});
