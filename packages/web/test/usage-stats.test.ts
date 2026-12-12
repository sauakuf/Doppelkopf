import { describe, expect, it } from 'vitest';
import { StatsStore, counterKeys, isoWeek as serverWeek, statsPage } from '../../../server/stats';
import { openSqlite } from '../../../server/sqlite-node';
import { isoWeek, startEvent } from '../src/usage-stats';

function memStore() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

describe('Nutzungsstatistik', () => {
  it('meldet ein Gerät je Tag, Woche und Monat nur einmal als aktiv', () => {
    const st = memStore();
    expect(startEvent(new Date('2026-12-10T08:00:00Z'), st, 'android')).toEqual({ e: 'start', p: 'android', n: 1, d: 1, w: 1, m: 1 });
    expect(startEvent(new Date('2026-12-10T20:00:00Z'), st, 'android')).toEqual({ e: 'start', p: 'android' });
    expect(startEvent(new Date('2026-12-11T09:00:00Z'), st, 'android')).toEqual({ e: 'start', p: 'android', d: 1 });
    expect(startEvent(new Date('2026-12-14T09:00:00Z'), st, 'android')).toEqual({ e: 'start', p: 'android', d: 1, w: 1 });
    expect(startEvent(new Date('2027-01-02T09:00:00Z'), st, 'web')).toEqual({ e: 'start', p: 'web', d: 1, w: 1, m: 1 });
  });

  it('rechnet Kalenderwochen auf beiden Seiten gleich', () => {
    for (const [d, w] of [
      ['2026-12-11', '2026-W50'],
      ['2026-12-14', '2026-W51'],
      ['2027-01-01', '2026-W53'],
      ['2027-01-04', '2027-W01'],
      ['2025-12-29', '2026-W01'],
    ]) {
      expect(isoWeek(d!)).toBe(w);
      expect(serverWeek(d!)).toBe(w);
    }
  });

  it('nimmt nur feste Schlüssel an', () => {
    expect(counterKeys({ e: 'game', mode: 'server', c: 'solo' })).toEqual(['spiel', 'spiel:server', 'vertrag:solo']);
    expect(counterKeys({ e: 'game', mode: 'irgendwas' })).toEqual([]);
    expect(counterKeys({ e: 'start', p: '<script>', d: 1 })).toEqual(['start', 'start:web', 'aktiv:tag', 'aktiv:tag:web']);
    expect(counterKeys({ e: 'game', mode: 'computer', c: 'x'.repeat(5000) })).toEqual(['spiel', 'spiel:computer']);
    expect(counterKeys('quatsch')).toEqual([]);
  });

  it('zählt je Tag und zeigt die Übersicht', () => {
    const s = new StatsStore(openSqlite());
    const now = new Date('2026-12-11T12:00:00Z');
    s.add({ e: 'start', p: 'ios', n: 1, d: 1, w: 1, m: 1 }, now);
    s.add({ e: 'start', p: 'web', d: 1, w: 1, m: 1 }, now);
    s.add({ e: 'game', mode: 'computer', c: 'normal' }, now);
    s.add({ e: 'game', mode: 'computer', c: 'solo' }, now);
    s.add({ e: 'game', mode: 'computer', c: 'solo' }, new Date('2026-12-09T12:00:00Z'));
    s.add({ e: 'server-runde' }, now);
    const days = s.days(30, now);
    expect(days).toHaveLength(30);
    expect(days[0]!.counts).toMatchObject({ 'aktiv:tag': 2, spiel: 2, 'vertrag:solo': 1, 'neu:ios': 1, 'server-runde': 1 });
    expect(days[2]!.counts.spiel).toBe(1);
    expect(s.totals().spiel).toBe(3);
    const html = statsPage(days, s.totals(), [{ at: '2026-12-10T10:00:00Z', kind: 'error', message: 'x is <undefined>', count: 3 }], now);
    expect(html).toContain('Aktive Geräte heute');
    expect(html).toContain('x is &lt;undefined&gt;');
    expect(html).toContain('iOS-App');
  });

  it('wirft alte Tage nach gut einem Jahr weg', () => {
    const s = new StatsStore(openSqlite());
    s.add({ e: 'game', mode: 'computer' }, new Date('2025-01-01T12:00:00Z'));
    s.add({ e: 'game', mode: 'computer' }, new Date('2026-12-11T12:00:00Z'));
    expect(s.totals().spiel).toBe(1);
  });
});
