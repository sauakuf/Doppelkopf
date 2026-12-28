// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ceremonyTimeline, layoutCeremony, placed } from '../src/ceremony';
import { Ceremony } from '../src/components/Ceremony';
import { winnerLine } from '../src/evening';
import { useCeremony } from '../src/hooks';
import { DEFAULT_PREFS } from '../src/prefs';
import { PrefsCtx } from '../src/prefs-context';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const players = (...totals: number[]) => totals.map((total, i) => ({ name: 'ABCDEFG'[i]!, total, color: '#000' }));
const stage = (width: number, ...totals: number[]) => layoutCeremony(placed(players(...totals)), width);

let root: Root;
let box: HTMLElement;
beforeEach(() => {
  box = document.body.appendChild(document.createElement('div'));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Treppchen', () => {
  it('Gleichstand teilt sich den Platz, auch mit Gleitkommaresten', () => {
    expect(placed(players(-3, 5, 3.0000000000000004, 3)).map((p) => [p.name, p.place])).toEqual([['B', 1], ['C', 2], ['D', 2], ['A', 4]]);
  });

  it('Sieger in der Mitte, Zweiter links, Dritter rechts', () => {
    const { columns } = stage(1200, 14, -9, 6, -11);
    const x = Object.fromEntries(columns.map((c) => [c.place, c.x]));
    expect(x[1]).toBe(600);
    expect(x[4]!).toBeLessThan(x[2]!);
    expect(x[2]!).toBeLessThan(x[1]!);
    expect(x[3]!).toBeGreaterThan(x[1]!);
  });

  it.each([[360, 4], [360, 7], [390, 3], [780, 7], [1280, 5]])('Breite %i mit %i Spielern: alle kommen vor, nichts ragt hinaus', (width, n) => {
    for (const totals of [[9, 7, 5, 3, 1, -1, -3], [2, 2, 2, 2, 2, 2, 2], [4, 1, 1, 1, 0, 0, 0]]) {
      const { columns, rest, colW } = stage(width, ...totals.slice(0, n));
      expect(columns.length + rest.length).toBe(n);
      expect(rest.every((r) => r.place > 3)).toBe(true);
      for (const c of columns) {
        expect(c.x - colW / 2).toBeGreaterThanOrEqual(0);
        expect(c.x + colW / 2).toBeLessThanOrEqual(width);
      }
    }
  });

  it('Der Sieger kommt zuletzt, gleiche Plätze gemeinsam', () => {
    const t = ceremonyTimeline([{ place: 1 }, { place: 2 }, { place: 2 }, { place: 4 }]);
    expect(t.reveals.map((r) => r.place)).toEqual([4, 2, 1]);
    expect(t.winnerAt).toBe(t.reveals[2]!.at);
    expect(t.end).toBeGreaterThan(t.winnerAt);
  });

  it('Überschrift', () => {
    const name = (p: number) => ['Du', 'Ben', 'Cleo'][p]!;
    expect(winnerLine([5, 2, -7], 0, name)).toBe('Du gewinnst mit +5');
    expect(winnerLine([2, 5, -7], 0, name)).toBe('Ben gewinnt mit +5');
    expect(winnerLine([5, 5, -10], 0, name)).toBe('Gleichstand mit +5');
  });
});

describe('Wann sie läuft', () => {
  let end = () => {};
  function Probe({ finished, allowed }: { finished: boolean; allowed: boolean }) {
    const { plays: on, end: done } = useCeremony(finished, allowed);
    end = done;
    return <>{on ? 'Ehrung' : 'Endstand'}</>;
  }
  const show = (finished: boolean, { allowed = true, animate = true } = {}) => {
    act(() =>
      root.render(
        <PrefsCtx.Provider value={{ ...DEFAULT_PREFS, animate }}>
          <Probe finished={finished} allowed={allowed} />
        </PrefsCtx.Provider>,
      ),
    );
    return box.textContent;
  };

  it('einmal am Rundenende und nach „Doch weiterspielen“ am neuen Ende wieder', () => {
    show(false);
    expect(show(true)).toBe('Ehrung');
    act(() => end());
    expect(show(true)).toBe('Endstand');
    show(false);
    expect(show(true)).toBe('Ehrung');
  });

  it('nicht beim Öffnen eines schon beendeten Tisches', () => {
    expect(show(true)).toBe('Endstand');
  });

  it('nicht ohne Animationen, auch nicht nachträglich beim Einschalten', () => {
    show(false, { animate: false });
    expect(show(true, { animate: false })).toBe('Endstand');
    expect(show(true)).toBe('Endstand');
  });

  it('nicht bei reduzierter Bewegung oder in Übungen', () => {
    show(false, { allowed: false });
    expect(show(true, { allowed: false })).toBe('Endstand');
    show(false);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    expect(show(true)).toBe('Endstand');
  });
});

describe('Überspringen', () => {
  const render = (onDone: () => void) => act(() => root.render(<Ceremony players={players(3, 1, -1, -3)} headline="A gewinnt mit +3" onDone={onDone} />));

  it('ohne Zeichenfläche geht es gleich zum Endstand', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const done = vi.fn();
    render(done);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('Klick und Escape beenden, ein Doppelklick auf „Zum Endstand“ nicht', () => {
    // Nimmt jeden Zeichenbefehl an.
    const command = () => ({ width: 10, addColorStop: () => {} });
    const g: unknown = new Proxy({}, { get: () => command, set: () => true });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(g as never);
    vi.stubGlobal('requestAnimationFrame', () => 1);
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const done = vi.fn();
    render(done);
    const button = box.querySelector('button')!;
    expect(document.activeElement).toBe(button);
    act(() => button.click());
    expect(done).not.toHaveBeenCalled();
    now += 1000;
    act(() => void button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    act(() => button.click());
    expect(done).toHaveBeenCalledTimes(1);
  });
});
