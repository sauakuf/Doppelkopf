import { beforeEach, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { betaFetchInit, betaToken, checkBeta, loadBeta, saveBeta, upgradeBeta, withKey } from '../src/beta';
import { BetaGate } from '../src/components/BetaGate';

class Mem {
  data = new Map<string, string>();
  getItem = (k: string) => this.data.get(k) ?? null;
  setItem = (k: string, v: string) => void this.data.set(k, v);
  removeItem = (k: string) => void this.data.delete(k);
  clear = () => this.data.clear();
}
const g = globalThis as { localStorage?: unknown };
const res = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });

describe('Beta-Passwort in der App', () => {
  beforeEach(() => {
    g.localStorage = new Mem();
  });

  it('ohne gespeichertes Passwort bleiben Adressen und Cookies wie bisher', () => {
    expect(withKey('wss://x.dev/room/ABCDEF?role=host')).toBe('wss://x.dev/room/ABCDEF?role=host');
    expect(betaFetchInit()).toEqual({ credentials: 'include' });
  });

  it('mit Passwort hängt es an jede Server-Adresse, ohne Cookie', () => {
    saveBeta({ server: 'https://x.dev', key: 'geheim & mehr' });
    expect(loadBeta()).toEqual({ server: 'https://x.dev', key: 'geheim & mehr' });
    expect(withKey('wss://x.dev/room/ABCDEF?role=host')).toBe('wss://x.dev/room/ABCDEF?role=host&key=geheim%20%26%20mehr');
    expect(withKey('https://x.dev/ratings')).toBe('https://x.dev/ratings?key=geheim%20%26%20mehr');
    expect(betaFetchInit()).toEqual({ credentials: 'omit' });
  });

  it('schickt statt des Passworts nur den Prüfwert, alte Speicherstände werden umgestellt', async () => {
    const t = await betaToken('pw');
    expect(t).toMatch(/^[0-9a-f]{64}$/);
    saveBeta({ server: 'https://x.dev', key: 'pw' });
    await upgradeBeta();
    expect(loadBeta()).toEqual({ server: 'https://x.dev', key: t, hashed: true });
    expect(withKey('wss://x.dev/room/ABCDEF?role=host')).toBe(`wss://x.dev/room/ABCDEF?role=host&k=${t}`);
    expect(withKey('wss://x.dev/room/ABCDEF')).not.toContain('pw');
  });

  it('prüft am Server: richtig, falsch, nicht erreichbar', async () => {
    const seen: string[] = [];
    const fake = (ok: number) => (async (u: string) => (seen.push(u), ok === 0 ? Promise.reject(new Error('offline')) : res(ok, { doppelkopf: 1 }))) as unknown as typeof fetch;
    expect(await checkBeta('https://x.dev/', 'pw', fake(200))).toBe('ok');
    expect(seen[0]).toBe('https://x.dev/server-info?key=pw');
    expect(await checkBeta('https://x.dev', 'pw', fake(401))).toBe('wrong');
    expect(await checkBeta('https://x.dev', 'pw', fake(0))).toBe('unreachable');
    expect(await checkBeta('x.dev', 'pw', fake(200))).toBe('unreachable');
  });

  it('Sperrbildschirm nur in der App und nur bis zur Freischaltung', () => {
    const child = <p>Spiel</p>;
    expect(renderToStaticMarkup(<BetaGate native={false}>{child}</BetaGate>)).toBe('<p>Spiel</p>');
    expect(renderToStaticMarkup(<BetaGate native>{child}</BetaGate>)).toContain('Freischalten');
    saveBeta({ server: 'https://x.dev', key: 'pw' });
    expect(renderToStaticMarkup(<BetaGate native>{child}</BetaGate>)).toBe('<p>Spiel</p>');
  });
});
