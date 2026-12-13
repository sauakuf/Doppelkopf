import { describe, expect, it } from 'vitest';
import { type Card, parseCardId } from '@doppelkopf/engine';
import { DEFAULT_NORMAL_ORDER, moveTo, normalizeOrder, sortByOrder, sortOwnHand } from '../src/sort';

const cards = (ids: string) => ids.split(' ').map(parseCardId);
const ids = (cs: Card[]) => cs.map((c) => `${c.suit}-${c.rank}-${c.copy}`).join(' ');

describe('Standardsortierung', () => {
  it('folgt der Vorgabe: Herz 10, Damen, Buben, dann Karo, Kreuz, Herz, Pik', () => {
    expect(DEFAULT_NORMAL_ORDER).toEqual([
      'herz-10',
      'kreuz-D', 'pik-D', 'herz-D', 'karo-D',
      'kreuz-B', 'pik-B', 'herz-B', 'karo-B',
      'karo-A', 'karo-10', 'karo-K', 'karo-9',
      'kreuz-A', 'kreuz-10', 'kreuz-K', 'kreuz-9',
      'herz-A', 'herz-K', 'herz-9',
      'pik-A', 'pik-10', 'pik-K', 'pik-9',
    ]);
  });

  it('Herz: Ass vor König vor Neun', () => {
    expect(ids(sortByOrder(cards('herz-K-1 herz-9-1 herz-A-1'), DEFAULT_NORMAL_ORDER, []))).toBe('herz-A-1 herz-K-1 herz-9-1');
  });

  it('sortiert eine Hand, Exemplare in fester Reihenfolge', () => {
    const hand = cards('pik-9-1 karo-9-1 herz-10-2 kreuz-D-1 herz-10-1 karo-A-1 kreuz-A-1');
    expect(ids(sortByOrder(hand, DEFAULT_NORMAL_ORDER, []))).toBe('herz-10-1 herz-10-2 kreuz-D-1 karo-A-1 karo-9-1 kreuz-A-1 pik-9-1');
  });

  it('stellt Schweine vor alles andere, in ihrer Rangfolge', () => {
    const hand = cards('herz-10-1 karo-A-1 karo-A-2 karo-9-1 karo-9-2');
    const promoted = [
      { suit: 'karo', rank: '9' },
      { suit: 'karo', rank: 'A' },
    ] as const;
    expect(ids(sortByOrder(hand, DEFAULT_NORMAL_ORDER, promoted))).toBe('karo-9-1 karo-9-2 karo-A-1 karo-A-2 herz-10-1');
  });

  it('nutzt eine eigene Reihenfolge', () => {
    const own = moveTo(DEFAULT_NORMAL_ORDER, 'pik-9', 'herz-10');
    expect(ids(sortByOrder(cards('herz-10-1 pik-9-1'), own, []))).toBe('pik-9-1 herz-10-1');
  });
});

describe('normalizeOrder', () => {
  it('ergänzt Fehlendes, entfernt Unbekanntes und Doppeltes', () => {
    const o = normalizeOrder(['pik-9', 'quatsch', 'pik-9', 'herz-10']);
    expect(o.slice(0, 2)).toEqual(['pik-9', 'herz-10']);
    expect(o).toHaveLength(24);
    expect(new Set(o)).toEqual(new Set(DEFAULT_NORMAL_ORDER));
    expect(normalizeOrder(undefined)).toEqual(DEFAULT_NORMAL_ORDER);
  });
});

describe('moveTo', () => {
  it('verschiebt nach vorn und nach hinten', () => {
    expect(moveTo(['a', 'b', 'c', 'd'], 'a', 'c')).toEqual(['b', 'c', 'a', 'd']);
    expect(moveTo(['a', 'b', 'c', 'd'], 'd', 'b')).toEqual(['a', 'd', 'b', 'c']);
    expect(moveTo(['a', 'b'], 'a', 'x')).toEqual(['a', 'b']);
  });
});

describe('Sortierung nach Wert', () => {
  it('Normalspiel: Trümpfe wie gewohnt vorn, Fehlkarten erst alle Asse, dann Zehnen, Könige, Neunen', () => {
    const hand = cards('pik-9-1 herz-K-1 kreuz-10-1 pik-A-1 herz-A-1 kreuz-A-1 karo-A-1 kreuz-D-1 herz-10-1 pik-K-1 kreuz-9-1');
    const out = sortOwnHand(hand, { solo: false, scheme: 'karo', order: DEFAULT_NORMAL_ORDER, promoted: [], sideSort: 'wert' });
    expect(ids(out)).toBe('herz-10-1 kreuz-D-1 karo-A-1 kreuz-A-1 herz-A-1 pik-A-1 kreuz-10-1 herz-K-1 pik-K-1 kreuz-9-1 pik-9-1');
  });

  it('nach Farbe bleibt die bisherige Sortierung', () => {
    const hand = cards('pik-9-1 herz-K-1 kreuz-A-1 pik-A-1');
    const out = sortOwnHand(hand, { solo: false, scheme: 'karo', order: DEFAULT_NORMAL_ORDER, promoted: [], sideSort: 'farbe' });
    expect(ids(out)).toBe(ids(sortByOrder(hand, DEFAULT_NORMAL_ORDER, [])));
  });

  it('Fleischlos: alles Fehl, also ganz nach Wert, Dame zwischen König und Bube', () => {
    const hand = cards('kreuz-B-1 pik-D-1 herz-A-1 kreuz-A-1 karo-9-1 pik-K-1');
    const out = sortOwnHand(hand, { solo: true, scheme: 'fleischlos', order: DEFAULT_NORMAL_ORDER, promoted: [], sideSort: 'wert' });
    expect(ids(out)).toBe('kreuz-A-1 herz-A-1 pik-K-1 pik-D-1 kreuz-B-1 karo-9-1');
  });

  it('Schweine bleiben ganz vorn', () => {
    const hand = cards('pik-A-1 karo-A-1 karo-A-2 kreuz-A-1');
    const out = sortOwnHand(hand, { solo: false, scheme: 'karo', order: DEFAULT_NORMAL_ORDER, promoted: [{ suit: 'karo', rank: 'A' }], sideSort: 'wert' });
    expect(ids(out)).toBe('karo-A-1 karo-A-2 kreuz-A-1 pik-A-1');
  });
});
