import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
});

const { setStatsEnabled, statsEnabled } = await import('../src/usage-stats');

describe('Nutzungsstatistik nur mit Zustimmung', () => {
  beforeEach(() => store.clear());
  it('ist ohne Zutun aus', () => {
    expect(statsEnabled()).toBe(false);
  });
  it('der frühere „aus“-Schlüssel schaltet nichts ein', () => {
    store.set('doppelkopf.stats.off', '0');
    expect(statsEnabled()).toBe(false);
  });
  it('an und wieder aus', () => {
    setStatsEnabled(true);
    expect(statsEnabled()).toBe(true);
    setStatsEnabled(false);
    expect(statsEnabled()).toBe(false);
  });
});
