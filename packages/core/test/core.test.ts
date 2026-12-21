import { describe, expect, it } from 'vitest';
import { IllegalActionError, RATING_START, applyRating, clone, createRng, pick, rateTable, shuffle } from '../src/index.js';

describe('core', () => {
  it('Zufall ist per Seed reproduzierbar, Mischen verliert nichts', () => {
    const a = createRng(42);
    const b = createRng(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    const items = Array.from({ length: 32 }, (_, i) => i);
    const mixed = shuffle(items, createRng(1));
    expect(mixed).not.toEqual(items);
    expect([...mixed].sort((x, y) => x - y)).toEqual(items);
    expect(pick(['a'], Math.random)).toBe('a');
  });

  it('Rangliste: Sieger gewinnt, Verlierer verliert, gleich viel', () => {
    const entries = rateTable({}, ['A', 'B', 'C'], [30, 0, -30], 12);
    expect(entries.map((e) => e.before)).toEqual([RATING_START, RATING_START, RATING_START]);
    expect(entries[0]!.delta).toBeGreaterThan(0);
    expect(entries[2]!.delta).toBe(-entries[0]!.delta);
    expect(applyRating({}, entries).A).toBe(entries[0]!.after);
    expect(rateTable({}, ['A'], [1], 1)).toEqual([]);
  });

  it('Fehler und Kopie', () => {
    const e = new IllegalActionError('x');
    expect(e).toBeInstanceOf(Error);
    expect(e.name).toBe('IllegalActionError');
    const o = { a: [1] };
    const c = clone(o);
    c.a.push(2);
    expect(o.a).toEqual([1]);
  });
});
