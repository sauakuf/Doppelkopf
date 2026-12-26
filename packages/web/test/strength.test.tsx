// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccuracyEntry } from '../src/accuracy';
import { StrengthView } from '../src/components/StrengthView';
import { GAMES_AGAIN, GAMES_NEEDED, GAMES_USED, LOST_BY_LEVEL, STRENGTHS, estimate, levelsBetween, placeOf, rate, ratedStore, strengthState } from '../src/strength';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let log: AccuracyEntry[] = [];
vi.mock('../src/accuracy', async (load) => ({ ...(await load<object>()), accuracyLog: () => log }));

/** Spiele mit diesem Verlust im Schnitt, abwechselnd etwas darüber und darunter. */
const games = (n: number, lost: number, spread = 0.5, from = 0): AccuracyEntry[] =>
  Array.from({ length: n }, (_, i) => ({ at: from + i, cards: 12, choices: 9, same: 6, good: 9, lost: lost + (i % 2 ? spread : -spread) }));

beforeEach(() => {
  localStorage.clear();
  log = [];
});

describe('Einschätzung aus den Spielen', () => {
  it('trifft jede Stufe an ihrem Messwert', () => {
    for (const [level, lost] of Object.entries(LOST_BY_LEVEL)) expect(STRENGTHS[Math.round(placeOf(lost))]).toBe(level);
  });

  it('steigt, je weniger man verliert, und bleibt auf der Skala', () => {
    const places = Array.from({ length: 200 }, (_, i) => placeOf(i / 10));
    for (const [i, p] of places.entries()) {
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThanOrEqual(STRENGTHS.length - 1);
      if (i) expect(p).toBeLessThanOrEqual(places[i - 1]!);
    }
    expect(placeOf(1000)).toBe(0);
  });

  it('braucht genug Spiele, und der Bereich wird mit mehr Spielen enger', () => {
    const at = LOST_BY_LEVEL.mittel;
    expect(estimate(games(GAMES_NEEDED - 1, at))).toBeNull();
    const few = estimate(games(GAMES_NEEDED, at))!;
    const many = estimate(games(GAMES_USED, at))!;
    expect(few.level).toBe('mittel');
    expect(levelsBetween(few)).toContain('mittel');
    expect(many.high - many.low).toBeLessThan(few.high - few.low);
  });

  it('nimmt nur die jüngsten Spiele', () => {
    const e = estimate([...games(300, LOST_BY_LEVEL.random), ...games(GAMES_USED, LOST_BY_LEVEL.schwer)])!;
    expect(e).toMatchObject({ level: 'schwer', games: GAMES_USED });
  });
});

describe('Ablauf', () => {
  it('zu wenig Spiele, dann bereit, dann fertig und nach neuen Spielen noch einmal', () => {
    log = games(10, 1);
    expect(strengthState()).toEqual({ kind: 'zu-wenig', games: 10 });
    expect(rate('profi')).toBeNull();
    log = games(GAMES_NEEDED, LOST_BY_LEVEL.leicht);
    expect(strengthState()).toEqual({ kind: 'bereit' });
    rate('profi', log, 1000);
    expect(strengthState()).toMatchObject({ kind: 'fertig', rated: { guess: 'profi', level: 'leicht' }, wait: GAMES_AGAIN });
    log = [...log, ...games(GAMES_AGAIN, 1, 0.5, 2000)];
    expect(strengthState()).toMatchObject({ wait: 0 });
  });

  it('übersteht Unsinn im Speicher', () => {
    localStorage.setItem('doppelkopf.einschaetzung.v1', '[{"guess":"kaiser"},null,7]');
    expect(ratedStore.get()).toEqual([]);
  });
});

describe('Anzeige', () => {
  function show() {
    const box = document.body.appendChild(document.createElement('div'));
    const root = createRoot(box);
    act(() => root.render(<StrengthView />));
    const click = (text: string) => act(() => [...box.querySelectorAll('button')].find((b) => b.textContent!.startsWith(text))!.click());
    return { box, click };
  }
  const ask = (guess: string, level: keyof typeof LOST_BY_LEVEL) => {
    log = games(GAMES_NEEDED, LOST_BY_LEVEL[level]);
    const s = show();
    // Vor der eigenen Schätzung verrät nichts das Ergebnis.
    expect(s.box.textContent).not.toContain('Du spielst wie');
    s.click(guess);
    s.click('Auswerten');
    return s.box.textContent!;
  };

  it('sagt, wie viele Spiele fehlen', () => {
    log = games(GAMES_NEEDED - 1, 1);
    expect(show().box.textContent).toContain('Ein Spiel fehlt noch');
  });
  it('vergleicht Schätzung und Ergebnis', () => {
    expect(ask('Meister', 'leicht')).toMatch(/Du spielst wie: Einsteiger.*3 Stufen schwächer, als du dachtest/);
    ratedStore.set([]);
    expect(ask('Geübt', 'schwer')).toMatch(/Du spielst wie: Könner.*eine Stufe besser, als du dachtest/);
    ratedStore.set([]);
    expect(ask('Könner', 'schwer')).toContain('Du hast dich genau richtig eingeschätzt');
  });
  it('bietet die ganze Skala an', () => {
    log = games(GAMES_NEEDED, 1);
    const names = [...show().box.querySelectorAll('.choice b')].map((b) => b.textContent);
    expect(names).toHaveLength(STRENGTHS.length satisfies number);
    expect(names[0]).toBe('Halbgott');
    expect(names.at(-1)).toBe('Schlechter als Random');
  });
});
