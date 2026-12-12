import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
});

const { setStatsEnabled, statsEnabled } = await import('../src/usage-stats');
const { errorReportsEnabled, reportError, setErrorReportsEnabled } = await import('../src/error-report');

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

describe('Fehlerberichte mit Widerspruch', () => {
  beforeEach(() => store.clear());
  it('sind ohne Zutun an, ausgeschaltet geht nichts hinaus', () => {
    expect(errorReportsEnabled()).toBe(true);
    setErrorReportsEnabled(false);
    const sent: string[] = [];
    expect(reportError({ kind: 'error', message: 'test-aus' }, (u) => sent.push(u))).toBe(false);
    expect(sent).toEqual([]);
    setErrorReportsEnabled(true);
    expect(errorReportsEnabled()).toBe(true);
  });
});
