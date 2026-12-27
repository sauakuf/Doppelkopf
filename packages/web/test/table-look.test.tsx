// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAtTable } from '../src/at-table';
import { Crest, crestLetter } from '../src/components/Crest';
import { CREST_INK, CREST_SHAPES, CREST_SYMBOLS, FIRST_LOOK, TABLE_COLORS, cleanTableLook } from '../src/net/table-look';
import { DEFAULT_PREFS, prefsStore, shownTheme, usePrefs } from '../src/prefs';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => void vi.unstubAllGlobals());

const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};

describe('Aussehen des Stammtischs', () => {
  it('nimmt nur Bekanntes an', () => {
    expect(cleanTableLook({ ...FIRST_LOOK, theme: 'filz', extra: 1 })).toEqual({ ...FIRST_LOOK, theme: 'filz' });
    for (const bad of [null, 'x', {}, { ...FIRST_LOOK, color: '#fff' }, { ...FIRST_LOOK, theme: 'marmor' }, { ...FIRST_LOOK, shape: 'toString' }]) expect(cleanTableLook(bad)).toBeNull();
  });

  it('hat nur Farben, auf denen das Zeichen gut zu lesen ist', () => {
    for (const c of TABLE_COLORS) for (const ink of [CREST_INK, '#ffffff']) expect((light(ink) + 0.05) / (light(c.hex) + 0.05), c.name).toBeGreaterThan(4.5);
  });

  it('zeichnet jedes Wappen, den Buchstaben aus dem Namen', () => {
    const el = document.createElement('div');
    const root = createRoot(el);
    act(() => root.render(CREST_SHAPES.flatMap((s) => CREST_SYMBOLS.map((y) => <Crest key={s.id + y.id} look={{ shape: s.id, symbol: y.id, color: 'blau' }} name="„östlich“" />))));
    expect(el.querySelectorAll('.crest .sign:not(:empty)')).toHaveLength(CREST_SHAPES.length * CREST_SYMBOLS.length);
    expect(el.querySelector('text')!.textContent).toBe('Ö');
    expect(crestLetter('🙂')).toBe('?');
    act(() => root.unmount());
  });

  it('zeigt den Hintergrund des Tisches, außer jemand braucht oder will den eigenen', () => {
    expect(shownTheme(DEFAULT_PREFS, 'nuss')).toBe('nuss');
    expect(shownTheme(DEFAULT_PREFS, null)).toBe('leinen');
    expect(shownTheme({ ...DEFAULT_PREFS, tableTheme: false }, 'nuss')).toBe('leinen');
    for (const colorProfile of ['kontrast', 'farbenblind'] as const) expect(shownTheme({ ...DEFAULT_PREFS, colorProfile }, 'nuss')).toBe('leinen');
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    expect(shownTheme(DEFAULT_PREFS, 'nuss')).toBe('leinen');
  });

  it('gilt nur am Tisch und ändert die gespeicherte Wahl nicht', () => {
    const Probe = () => (usePrefs(), null);
    const root = createRoot(document.createElement('div'));
    act(() => root.render(<Probe />));
    const tone = () => document.documentElement.dataset.tone;
    expect(tone()).toBe('light');
    act(() => setAtTable({ name: 'Runde', look: { ...FIRST_LOOK, theme: 'nuss' } }));
    expect(tone()).toBe('dark');
    expect(prefsStore.get().theme).toBe('leinen');
    act(() => setAtTable(null));
    expect(tone()).toBe('light');
    act(() => root.unmount());
  });
});
