import { beforeEach, describe, expect, it } from 'vitest';
import { loadOnline } from '../src/components/Online';

class Mem {
  data = new Map<string, string>();
  getItem = (k: string) => this.data.get(k) ?? null;
  setItem = (k: string, v: string) => void this.data.set(k, v);
  removeItem = (k: string) => void this.data.delete(k);
  clear = () => this.data.clear();
}
const g = globalThis as { localStorage?: unknown; sessionStorage?: unknown };

describe('Online: mehrere Tabs am selben Rechner', () => {
  beforeEach(() => {
    g.localStorage = new Mem();
    g.sessionStorage = new Mem();
  });

  it('jeder Tab hat sein eigenes Erkennungszeichen, ein neu geladener Tab behält seins', () => {
    const a = loadOnline().token;
    expect(loadOnline().token).toBe(a); // derselbe Tab, neu geladen
    g.sessionStorage = new Mem(); // neuer Tab, gleicher Browser (localStorage geteilt)
    const b = loadOnline().token;
    expect(b).not.toBe(a);
  });
});
