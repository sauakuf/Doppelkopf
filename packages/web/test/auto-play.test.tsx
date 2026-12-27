// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyAction, cardId, legalPlays, simpleBotAction } from '@doppelkopf/engine';
import { legalPlays as skLegal, schafkopfBotAction } from '@doppelkopf/schafkopf-engine';
import { BAUERN_RULES, ISKO_RULES, bauernBotAction, cardId as otherId, createRng, legalBauernPlays, legalPlays as skatLegal, skatBotAction } from '@doppelkopf/skat-engine';
import { botAction, cardId as stId, legalPlays as stLegal } from '@doppelkopf/stiche-engine';
import { autoPlayDelay, useAutoPlay } from '../src/auto-play';
import { GameScreen } from '../src/components/GameScreen';
import { settingItems } from '../src/components/Settings';
import { SchafkopfBoard } from '../src/games/schafkopf/SchafkopfScreen';
import * as sk from '../src/games/schafkopf/table';
import { BauernBoard } from '../src/games/skat/BauernScreen';
import { SkatBoard } from '../src/games/skat/SkatScreen';
import { bauernAct, humanSeat, newBauernTable, newSkatTable, skatAct } from '../src/games/skat/skat-table';
import { StBoard } from '../src/games/stiche/StBoard';
import { newStTable, sanitizeOptions, stAct } from '../src/games/stiche/st-table';
import { DEFAULT_PREFS, type Prefs, sanitizePrefs } from '../src/prefs';
import { PrefsCtx } from '../src/prefs-context';
import { type Table, actorOf, newTable } from '../src/table-logic';
import { useTable } from '../src/useTable';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
beforeEach(() => {
  Element.prototype.scrollTo ??= () => {};
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  localStorage.clear();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
function mount(el: React.ReactElement) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() => root!.render(el));
}

const ON: Prefs = { ...DEFAULT_PREFS, autoPlay: true };

describe('Spanne', () => {
  it('ist aus, mit 3 bis 17 Sekunden voreingestellt', () => {
    expect(DEFAULT_PREFS).toMatchObject({ autoPlay: false, autoPlaySec: [3, 17] });
  });

  it('gilt von 1 bis 20 Sekunden, „bis“ über „von“; anderes wird zum Standard', () => {
    expect(sanitizePrefs({ autoPlaySec: [1, 20] }).autoPlaySec).toEqual([1, 20]);
    for (const bad of [[0, 5], [3, 21], [9, 4], [5, 5], [1.5, 4], [3], 'x', null]) expect(sanitizePrefs({ autoPlaySec: bad }).autoPlaySec).toEqual([3, 17]);
  });

  it('die Wartezeit liegt darin', () => {
    expect([0, 0.5, 1].map((r) => autoPlayDelay([3, 17], () => r))).toEqual([3000, 10_000, 17_000]);
  });

  it('in den Einstellungen rückt die andere Grenze mit', () => {
    const got: Partial<Prefs>[] = [];
    mount(<>{settingItems(ON, (p) => got.push(p)).find((x) => x.id === 'autoPlay')!.body}</>);
    const [from, to] = [...document.querySelectorAll('select')];
    const pick = (el: HTMLSelectElement, v: string) => act(() => {
      el.value = v;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect([from!.options[0]!.value, from!.options[18]!.value, to!.options[0]!.value, to!.options[18]!.value]).toEqual(['1', '19', '2', '20']);
    pick(from!, '18');
    pick(to!, '2');
    expect(got).toEqual([{ autoPlaySec: [18, 19] }, { autoPlaySec: [1, 2] }]);
  });
});

describe('useAutoPlay', () => {
  const played: string[] = [];
  beforeEach(() => void (played.length = 0));
  function View(p: { prefs?: Prefs; turn?: string; legal?: string[]; handSize?: number; paused?: boolean }) {
    useAutoPlay({ prefs: ON, turn: '1', legal: ['a'], handSize: 5, paused: false, play: (c) => played.push(c), ...p });
    return null;
  }
  const show = (p: Parameters<typeof View>[0]) => act(() => root!.render(<View {...p} />));

  it('legt nach der gewürfelten Zeit, nicht vorher', () => {
    mount(<View />);
    wait(9999);
    expect(played).toEqual([]);
    wait(1);
    expect(played).toEqual(['a']);
  });

  it.each([
    ['ausgeschaltet', { prefs: DEFAULT_PREFS }],
    ['mit Auswahl', { legal: ['a', 'b'] }],
    ['nicht am Zug', { legal: [] }],
    ['bei der letzten Karte (die legt der Tisch)', { handSize: 1 }],
  ])('nichts %s', (_, p) => {
    mount(<View {...p} />);
    wait(60_000);
    expect(played).toEqual([]);
  });

  it('eine Unterbrechung würfelt nicht neu und lässt danach noch eine Sekunde', () => {
    mount(<View />);
    wait(4000);
    show({ paused: true });
    wait(2000);
    show({ paused: false });
    wait(3999);
    expect(played).toEqual([]);
    show({ paused: true });
    wait(30_000);
    expect(played).toEqual([]);
    show({ paused: false });
    wait(999);
    expect(played).toEqual([]);
    wait(1);
    expect(played).toEqual(['a']);
  });

  it('beim nächsten Zug zählt die Zeit neu', () => {
    mount(<View />);
    wait(8000);
    show({ turn: '2', legal: ['b'] });
    wait(9999);
    expect(played).toEqual([]);
    wait(1);
    expect(played).toEqual(['b']);
  });
});

describe('am Tisch', () => {
  /** Doppelkopf bis zu einem Stand, in dem der Mensch genau `one` (eine) oder mehrere Karten legen darf. */
  function until(one: boolean): Table {
    for (let seed = 1; seed < 50; seed++) {
      const t = newTable('Till', 1, seed);
      let g = t.game;
      for (let i = 0; i < 500 && g.phase !== 'finished'; i++) {
        const seat = actorOf(g)!;
        if (g.phase === 'playing' && seat === t.human && g.hands[seat]!.length > 2 && (legalPlays(g).length === 1) === one) return { ...t, game: g };
        g = applyAction(g, simpleBotAction(g, seat)!);
      }
    }
    throw new Error('Stand nicht erreicht');
  }
  function Doko({ t, prefs, out }: { t: Table; prefs: Prefs; out: { t?: Table } }) {
    const ctl = useTable(() => t, { blockMs: 0, paused: false, persist: false });
    out.t = ctl.table;
    return <GameScreen ctl={ctl} prefs={prefs} paused={false} tools={null} onNewRound={() => {}} />;
  }
  const mine = (t: Table) => t.game.actions.filter((a) => a.type === 'play' && a.seat === t.human);

  it('Doppelkopf: legt die einzige erlaubte Karte', () => {
    const t = until(true);
    const card = cardId(legalPlays(t.game)[0]!);
    const out: { t?: Table } = {};
    mount(<Doko t={t} prefs={ON} out={out} />);
    wait(9900);
    expect(mine(out.t!)).toHaveLength(mine(t).length);
    wait(200);
    expect(mine(out.t!).at(-1)).toMatchObject({ card });
    expect(mine(out.t!)).toHaveLength(mine(t).length + 1);
  });

  it.each([
    ['ausgeschaltet', true, DEFAULT_PREFS],
    ['mit Auswahl', false, ON],
  ] as const)('Doppelkopf: wartet %s', (_, one, prefs) => {
    const t = until(one);
    const out: { t?: Table } = {};
    mount(<Doko t={t} prefs={prefs} out={out} />);
    wait(25_000);
    expect(mine(out.t!)).toHaveLength(mine(t).length);
  });
});

describe('andere Stichspiele', () => {
  const noop = () => {};
  const spy = vi.fn();
  beforeEach(() => void spy.mockClear());

  /** Spielt mit einfachen Computern, bis Platz 0 am Zug ist und `stop` gilt; sonst das nächste Blatt. */
  function until<T extends { game: { phase: string } }>(make: (seed: number) => T, step: (t: T, seed: number) => T, stop: (t: T) => boolean): T {
    for (let seed = 1; seed < 200; seed++) {
      let t = make(seed);
      while (t.game.phase !== 'finished') {
        if (t.game.phase === 'playing' && stop(t)) return t;
        t = step(t, seed);
      }
    }
    throw new Error('Stand nicht erreicht');
  }
  const cases = {
    Skat: (n: number) => {
      const rng = createRng(1);
      const t = until(
        (seed) => newSkatTable({ rules: ISKO_RULES, rounds: 2, levels: ['leicht', 'leicht'] }, seed),
        (x) => skatAct(x, ([x.game.turn!, 0, 1, 2] as const).map((s) => skatBotAction(x.game, s, 'leicht', rng)).find(Boolean)!),
        (x) => x.game.turn === humanSeat(x) && x.game.hands[humanSeat(x)]!.length > 1 && skatLegal(x.game).length === n,
      );
      return { seat: humanSeat(t) as number, legal: skatLegal(t.game).map(otherId), el: <SkatBoard table={t} act={spy} onNext={noop} onHelp={noop} deck="franzoesisch" /> };
    },
    Bauernskat: (n: number) => {
      const rng = createRng(1);
      const t = until(
        (seed) => newBauernTable(BAUERN_RULES, 'leicht', 3, seed),
        (x) => bauernAct(x, bauernBotAction(x.game, x.game.turn!, 'leicht', rng)!),
        (x) => x.game.turn === 0 && x.game.tricks.length < 12 && legalBauernPlays(x.game).length === n,
      );
      return { seat: 0, legal: legalBauernPlays(t.game).map(otherId), el: <BauernBoard table={t} opponent="Herbert" act={spy} onNext={noop} deck="franzoesisch" /> };
    },
    Schafkopf: (n: number) => {
      const rng = createRng(1);
      const t = until(
        () => sk.newTable(['Till'], { rules: sk.sanitizeRules(null), rounds: 1, levels: ['leicht'] }, 0),
        (x) => sk.act(x, schafkopfBotAction(x.game, x.game.turn!, 'leicht', rng)!),
        (x) => x.game.turn === 0 && x.game.hands[0]!.length > 1 && skLegal(x.game).length === n,
      );
      return { seat: 0, legal: skLegal(t.game).map(otherId), el: <SchafkopfBoard table={t} me={0} act={spy} onNext={noop} onMore={noop} onSheet={noop} deck="deutsch" tips={false} /> };
    },
    Stiche: (n: number) => {
      const rng = createRng(1);
      const t = until(
        (seed) => newStTable(['Till'], sanitizeOptions({ course: 'runter' }), seed),
        (x) => stAct(x, botAction(x.game, x.game.turn!, 'leicht', rng)!),
        (x) => x.game.turn === 0 && x.game.hands[0]!.length > 1 && stLegal(x.game).length === n,
      );
      return { seat: 0, legal: stLegal(t.game).map(stId), el: <StBoard table={t} act={spy} onNext={noop} onSheet={noop} end={null} /> };
    },
  };
  const names = Object.keys(cases) as (keyof typeof cases)[];

  it.each(names)('%s: legt die einzige erlaubte Karte', (game) => {
    const { seat, legal, el } = cases[game](1);
    mount(<PrefsCtx value={ON}>{el}</PrefsCtx>);
    wait(9999);
    expect(spy).not.toHaveBeenCalled();
    wait(1);
    expect(spy.mock.calls).toEqual([[{ type: 'play', seat, card: legal[0] }]]);
  });

  it.each(names)('%s: wartet mit Auswahl und wenn es aus ist', (game) => {
    mount(<PrefsCtx value={ON}>{cases[game](2).el}</PrefsCtx>);
    wait(25_000);
    act(() => root!.render(<PrefsCtx value={DEFAULT_PREFS}>{cases[game](1).el}</PrefsCtx>));
    wait(25_000);
    expect(spy).not.toHaveBeenCalled();
  });
});
