// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CARD_BACKS } from '../src/card-backs';
import { useTableSounds } from '../src/hooks';
import { setOwnLook, setShownGame } from '../src/look';
import { DEFAULT_SOUNDS, cleanSounds, playSound } from '../src/notify';
import { usePrefs } from '../src/prefs';
import { loadSkatPrefs, useSkatPrefs } from '../src/games/skat/skat-prefs';
import { GameSettingsDialog } from '../src/games/GameSettingsDialog';

vi.mock('../src/notify', async (orig) => ({ ...(await orig<typeof import('../src/notify')>()), playSound: vi.fn() }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
beforeEach(() => {
  localStorage.clear();
  setShownGame('doppelkopf');
  root = createRoot(document.body.appendChild(document.createElement('div')));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
});

describe('Aussehen für alle oder nur für ein Spiel', () => {
  let app: ReturnType<typeof usePrefs>;
  let skat: ReturnType<typeof useSkatPrefs>;
  const Probe = () => ((app = usePrefs()), (skat = useSkatPrefs()), null);
  const show = (g: Parameters<typeof setShownGame>[0]) => act(() => setShownGame(g));

  it('gilt zunächst überall, auf Wunsch nur im gezeigten Spiel, und lässt sich zurücknehmen', () => {
    act(() => root.render(<Probe />));
    act(() => app.update({ theme: 'filz' }));
    show('skat');
    expect(app.prefs.theme).toBe('filz');
    act(() => setOwnLook('theme', app.prefs.theme));
    act(() => app.update({ theme: 'nuss', animate: false }));
    expect(app.prefs.theme).toBe('nuss');
    show('doppelkopf');
    // Nur das Aussehen ist eigen, alles andere gilt weiter für alle.
    expect(app.prefs).toMatchObject({ theme: 'filz', animate: false });
    act(() => app.update({ theme: 'rose' }));
    show('skat');
    expect(app.prefs.theme).toBe('nuss');
    act(() => setOwnLook('theme', undefined));
    expect(app.prefs.theme).toBe('rose');
  });

  it('ein Farbprofil gilt mit seinem Vierfarbenblatt in jedem Spiel', () => {
    act(() => root.render(<Probe />));
    show('skat');
    act(() => setOwnLook('fourColor', false));
    show('doppelkopf');
    act(() => app.update({ colorProfile: 'kontrast', suitMarks: true, fourColor: true }));
    show('skat');
    expect(app.prefs.fourColor).toBe(true);
  });

  it('Blatt: passend zum Spiel, fest gewählt überall, oder eigenes je Spiel', () => {
    act(() => root.render(<Probe />));
    const deck = (g: Parameters<typeof setShownGame>[0]) => (show(g), skat[0].deck);
    expect([deck('skat'), deck('schafkopf'), deck('maumau')]).toEqual(['franzoesisch', 'deutsch', 'franzoesisch']);
    act(() => skat[1]({ deck: 'franzoesisch' }));
    expect([deck('skat'), deck('schafkopf')]).toEqual(['franzoesisch', 'franzoesisch']);
    act(() => setOwnLook('deck', 'deutsch'));
    expect([deck('skat'), deck('schafkopf')]).toEqual(['franzoesisch', 'deutsch']);
  });

  it('früher gespeichertes „französisch“ war nur der Standard, „deutsch“ bleibt', () => {
    setShownGame('schafkopf');
    localStorage.setItem('skat.prefs.v1', JSON.stringify({ deck: 'franzoesisch', tempo: 'schnell' }));
    expect(loadSkatPrefs()).toMatchObject({ deck: 'deutsch', deckChoice: 'passend', tempo: 'schnell' });
    setShownGame('skat');
    localStorage.setItem('skat.prefs.v1', JSON.stringify({ deck: 'deutsch' }));
    expect(loadSkatPrefs().deck).toBe('deutsch');
  });

  it('im Dialog: Häkchen „Nur für Schafkopf“ unter dem Blatt', () => {
    setShownGame('schafkopf');
    act(() => root.render(<GameSettingsDialog game="schafkopf" onClose={() => {}} />));
    const group = document.querySelector('[aria-label="Blatt"]')!;
    expect(group.textContent).toContain('Nur für Schafkopf');
    act(() => group.querySelector<HTMLInputElement>('input')!.click());
    act(() => [...group.querySelectorAll('button')].find((b) => b.textContent === 'Französisch')!.click());
    expect(loadSkatPrefs().deck).toBe('franzoesisch');
    setShownGame('skat');
    expect(loadSkatPrefs().deckChoice).toBe('passend');
  });

  it('jede Rückseite gibt es einmal, unbekannte werden zur ersten', () => {
    expect(new Set(CARD_BACKS.map((b) => b.id)).size).toBe(CARD_BACKS.length);
    localStorage.setItem('doppelkopf.prefs.v1', JSON.stringify({ cardBack: 'gibtsnicht' }));
    act(() => root.render(<Probe />));
    expect(app.prefs.cardBack).toBe('ornament');
  });
});

describe('Töne am Tisch', () => {
  const play = vi.mocked(playSound);
  const sounds = { ...DEFAULT_SOUNDS, dran: 'ding', karte: 'holz', stich: 'muenzen', stichAndere: 'wischen', ende: 'gong' };
  const Table = (e: Parameters<typeof useTableSounds>[0]) => (useTableSounds(e, sounds), null);
  const step = (e: Partial<Parameters<typeof useTableSounds>[0]>) => {
    play.mockClear();
    act(() => root.render(<Table game={1} laid={0} mine={false} over={false} {...e} />));
    return play.mock.calls.map(([id]) => id);
  };

  it('Karte, Stich, am Zug und Spielende, beim Öffnen still', () => {
    expect(step({ laid: 2 })).toEqual([]);
    expect(step({ laid: 3, mine: true })).toEqual(['holz', 'ding']);
    expect(step({ laid: 4, tricks: 1, won: 1, mine: true })).toEqual(['holz', 'muenzen']);
    expect(step({ laid: 8, tricks: 2, won: 1 })).toEqual(['holz', 'wischen']);
    expect(step({ laid: 48, tricks: 12, won: 1, over: true })).toEqual(['holz', 'wischen', 'gong']);
    // Neu gegeben: nur, wenn man selbst herauskommt.
    expect(step({ game: 2, mine: true })).toEqual(['ding']);
  });

  it('prüft gespeicherte Töne: Karten bekommen nur kurze', () => {
    expect(cleanSounds(null)).toEqual(DEFAULT_SOUNDS);
    expect(cleanSounds({ karte: 'turmglocke', dran: 'turmglocke', stich: 'erinnerung', warteraum: 'aus' })).toEqual({ ...DEFAULT_SOUNDS, dran: 'turmglocke', warteraum: 'aus' });
  });
});
