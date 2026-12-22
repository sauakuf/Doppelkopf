import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearTableLink, parseTableLink, tableLink } from '../src/table-link';

describe('Link zum Tisch', () => {
  afterEach(() => vi.unstubAllGlobals());
  const page = (href: string) => {
    const url = new URL(href);
    const w = { top: null as unknown, self: null as unknown };
    w.top = w.self = w;
    vi.stubGlobal('window', w);
    vi.stubGlobal('location', url);
    const seen: string[] = [];
    vi.stubGlobal('history', { replaceState: (_: unknown, __: string, u: string) => seen.push(u) });
    return seen;
  };

  it('eigener Server: dessen Adresse; direkt: die offene Seite; hin und zurück', () => {
    page('https://spiel.dev/doko/?x=1');
    const server = tableLink('ABC234', { way: 'server', serverUrl: ' https://dk.dev/ ' })!;
    expect(server).toBe('https://dk.dev/?tisch=ABC234');
    expect(parseTableLink(server)).toEqual({ code: 'ABC234', way: 'server' });
    const direct = tableLink('ABC234', { way: 'p2p', serverUrl: 'https://dk.dev' })!;
    expect(direct).toBe('https://spiel.dev/doko/?tisch=ABC234&weg=direkt');
    expect(parseTableLink(`Komm an meinen Tisch! ${direct}\nOder Code`)).toEqual({ code: 'ABC234', way: 'p2p' });
  });

  it('ohne Webadresse gibt es keinen Link', () => {
    page('file:///app/index.html');
    expect(tableLink('ABC234', { way: 'p2p', serverUrl: '' })).toBeNull();
    expect(tableLink('ABC234', { way: 'server', serverUrl: 'dk.dev' })).toBeNull();
  });

  it('andere Adressen und Codes sind kein Tisch', () => {
    for (const t of ['', '?konto=ABC234', '?tisch=ABC', '?tisch=ABC2345', 'ABC234']) expect(parseTableLink(t)).toBeNull();
  });

  it('nimmt nur den Tisch aus der Adresse', () => {
    const seen = page('https://dk.dev/?tisch=ABC234&weg=direkt&peer=x');
    clearTableLink();
    expect(seen).toEqual(['https://dk.dev/?peer=x']);
  });
});
