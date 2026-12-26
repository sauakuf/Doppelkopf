// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BAUERN_RULES, bauernBotAction, bauernWinningIndex, createRng, parseCardId } from '@doppelkopf/skat-engine';
import { settingItems } from '../src/components/Settings';
import { GAME_SETTINGS, GameSettingsDialog } from '../src/games/GameSettingsDialog';
import { MAU_RULES, applyMau, createMauGame, legalMauPlays } from '../src/games/maumau/engine';
import { mauNews, newEvents } from '../src/games/maumau/mau-news';
import { applyRomme, createRomme, ROMME_RULES } from '../src/games/romme/engine';
import { cardId as rommeId } from '../src/games/romme/melds';
import { rommeNews } from '../src/games/romme/romme-news';
import { schwimmenNews } from '../src/games/schwimmen/SchwimmenBoard';
import { DEFAULT_RULES, applyAction, createMatch } from '../src/games/schwimmen/engine';
import { bauernNews } from '../src/games/skat/bauern-news';
import { bauernAct, newBauernTable } from '../src/games/skat/skat-table';
import { loadSkatPrefs, useSkatPrefs } from '../src/games/skat/skat-prefs';
import { kontraPause, useKontra } from '../src/games/table-feel';
import { DEFAULT_PREFS } from '../src/prefs';
import { PrefsCtx } from '../src/prefs-context';
import { sideByValue } from '../src/sort';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];
afterEach(() => {
  act(() => roots.splice(0).forEach((r) => r.unmount()));
  document.body.innerHTML = '';
  localStorage.clear();
  vi.useRealTimers();
});
function mount(el: React.ReactElement) {
  const box = document.body.appendChild(document.createElement('div'));
  const root = createRoot(box);
  roots.push(root);
  act(() => root.render(el));
  return { box, render: (next: React.ReactElement) => act(() => root.render(next)) };
}

describe('Einstellungen der Spiele neben Doppelkopf', () => {
  it('nennen nur Einstellungen, die es gibt, jede einmal', () => {
    const known = settingItems(DEFAULT_PREFS, () => {}, false, {}).map((it) => it.id);
    for (const { items } of Object.values(GAME_SETTINGS)) {
      expect(items.filter((id) => !known.includes(id))).toEqual([]);
      expect(new Set(items).size).toBe(items.length);
    }
  });

  it('Tipps und Tempo: online entscheiden der Tisch und der Gastgeber', () => {
    const text = (online?: 'host' | 'guest') => {
      mount(<GameSettingsDialog game="schafkopf" online={online} onClose={() => {}} />);
      const t = document.body.textContent!;
      act(() => roots.splice(0).forEach((r) => r.unmount()));
      return t;
    };
    expect(text()).toMatch(/„💡 Tipp“ zeigen/);
    expect(text()).toContain('Tempo:');
    expect(text('host')).not.toMatch(/„💡 Tipp“ zeigen/);
    expect(text('host')).toContain('Tempo:');
    expect(text('guest')).not.toContain('Tempo:');
    expect(text('guest')).toContain('Karten:');
  });

  it('Blatt und Kartengröße gelten sofort in allen Bausteinen', () => {
    let table = '';
    let change: ReturnType<typeof useSkatPrefs>[1];
    const Table = () => ((table = useSkatPrefs()[0].cardSize), null);
    const Dialog = () => ((change = useSkatPrefs()[1]), null);
    mount(<><Table /><Dialog /></>);
    expect(table).toBe('normal');
    act(() => change({ cardSize: 'gross' }));
    expect(table).toBe('gross');
    expect(loadSkatPrefs().cardSize).toBe('gross');
  });
});

describe('Kontra: Einblendung und Kartensperre', () => {
  let out: ReturnType<typeof useKontra>;
  const Probe = ({ no, count }: { no: number; count: number }) => ((out = useKontra(no, count, count ? { text: 'Anna: Kontra!', party: 'kontra' } : null)), null);
  const view = (no: number, count: number, blockSeconds: number) => (
    <PrefsCtx.Provider value={{ ...DEFAULT_PREFS, notifySound: false, blockSeconds }}>
      <Probe no={no} count={count} />
    </PrefsCtx.Provider>
  );

  it.each([1, 2, 5])('sperrt %i s und gibt die Karten danach wieder frei', (sec) => {
    vi.useFakeTimers();
    const m = mount(view(1, 0, sec));
    expect(out.locked).toBe(false);
    m.render(view(1, 1, sec));
    expect(out.locked).toBe(true);
    expect(out.banner?.text).toBe('Anna: Kontra!');
    act(() => void vi.advanceTimersByTime(sec * 1000 - 100));
    expect(out.locked).toBe(true);
    act(() => void vi.advanceTimersByTime(2000));
    expect(out.locked).toBe(false);
    expect(out.banner).toBeNull();
  });

  it('meldet beim Öffnen nichts nach und sperrt ohne Sperrzeit nicht', () => {
    const m = mount(view(1, 1, 2));
    expect(out).toEqual({ banner: null, locked: false });
    m.render(view(1, 2, 0));
    expect(out.locked).toBe(false);
    expect(out.banner?.intensity).toBe(2);
  });

  it('auch die Computer warten nach dem Kontra', () => {
    expect(kontraPause([{ type: 'kontra' }], 2, 500)).toBe(2000);
    expect(kontraPause([{ type: 'play' }], 2, 500)).toBe(500);
    expect(kontraPause([{ type: 'kontra' }], 2, -1)).toBe(-1);
  });
});

it('Handkarten nach Wert: Trümpfe bleiben vorn, die Farben mischen sich', () => {
  const hand = ['kreuz-B', 'karo-A', 'kreuz-A', 'kreuz-7', 'herz-A', 'herz-K'].map((id) => parseCardId(id));
  const sorted = sideByValue(hand, (c) => c.rank === 'B' || c.suit === 'karo', ['A', '10', 'K', 'D', '9', '8', '7']);
  expect(sorted.map((c) => `${c.suit}-${c.rank}`)).toEqual(['kreuz-B', 'karo-A', 'kreuz-A', 'herz-A', 'herz-K', 'kreuz-7']);
});

describe('Vorlesen', () => {
  const name = (s: number) => (s === 0 ? 'Du' : 'Anna');

  it('Mau-Mau: nur das Neue, auch wenn das Protokoll vorn gekürzt ist', () => {
    const [a, b, c] = [1, 2, 3].map((n) => ({ type: 'draw', seat: 0, n }) as never);
    expect(newEvents([a!, b!], [b!, c!])).toEqual([c]);
    expect(newEvents([], [a!])).toEqual([a]);
    expect(newEvents([a!], [a!])).toEqual([]);
    let g = createMauGame(MAU_RULES, 2, 0, 5);
    for (let seed = 5; !legalMauPlays(g, 1).some((x) => x.rank === '10' || x.rank === 'K' || x.rank === 'D'); seed++) g = createMauGame(MAU_RULES, 2, 0, seed);
    expect(g.turn).toBe(1);
    const card = legalMauPlays(g, 1).find((x) => x.rank === '10' || x.rank === 'K' || x.rank === 'D')!;
    const next = applyMau(g, { type: 'play', seat: 1, card: `${card.suit}-${card.rank}` } as never);
    const news = mauNews(g, next, 0, name, 'franzoesisch');
    expect(news[0]).toMatchObject({ kind: 'card' });
    expect(news[0]!.text).toMatch(/^Anna legt /);
    expect(news.at(-1)!.text).toMatch(/^Du bist dran\./);
  });

  it('Bauernskat: Ansage, Karten, Stiche und Ergebnis; der Rahmen zeigt den Gewinner des Stichs', () => {
    let t = newBauernTable(BAUERN_RULES, 'leicht', 3, 4);
    const rng = createRng(4);
    const all: string[] = [];
    while (t.game.phase !== 'finished') {
      const from = t.game.actions.length;
      const turn = t.game.turn!;
      const second = t.game.currentTrick?.plays.length === 1 ? t.game : null;
      if (second) expect(bauernWinningIndex(second)).toBe(0);
      t = bauernAct(t, bauernBotAction(t.game, turn, 'leicht', rng)!);
      all.push(...bauernNews(t.game, from, 0, name, 'franzoesisch').map((n) => `${n.kind}|${n.text}`));
    }
    const text = all.join('\n');
    expect(text).toMatch(/info\|(Du spielst|Anna spielt) /);
    expect(text).toMatch(/own-card\|Du legst /);
    expect(text).toMatch(/card\|Anna legt /);
    expect(text.match(/den Stich, \d+ Punkte\./g)).toHaveLength(t.game.tricks.length);
    expect(text).toMatch(/Du bist am Zug\./);
  });

  it('Rommé: Züge der anderen und die Ablage, wenn man dran ist', () => {
    const start = createRomme(ROMME_RULES, 2, 0, 5);
    const drawn = applyRomme(start, { type: 'draw', seat: 1, from: 'stock' });
    // Was jemand vom Stapel zieht, wird nie genannt.
    expect(rommeNews(start, drawn, 0, name).map((n) => n.text)).toEqual(['Anna zieht vom Stapel.']);
    const next = applyRomme(drawn, { type: 'discard', seat: 1, card: rommeId(drawn.hands[1]![0]!) });
    const news = rommeNews(drawn, next, 0, name).map((n) => n.text);
    expect(news[0]).toMatch(/^Anna wirft .+ ab\.$/);
    expect(news.at(-1)).toMatch(/^Du bist dran\./);
  });

  it('Schwimmen: Züge der anderen und die Mitte, wenn man dran ist', () => {
    const players = ['Till', 'Anna'].map((n) => ({ name: n }));
    let m = createMatch(players as never, { ...DEFAULT_RULES, dealerChoice: false }, 3);
    while (m.round.turn !== 1) m = applyAction(m, { type: 'pass', seat: 0 });
    const from = m.round.log.length;
    m = applyAction(m, { type: 'knock', seat: 1 });
    const news = schwimmenNews(m, from, 0, 'franzoesisch').map((n) => n.text);
    expect(news[0]).toBe('Anna klopft.');
    expect(news[1]).toMatch(/^Du bist dran, dein letzter Zug\. In der Mitte: .+, .+, .+\.$/);
  });
});
