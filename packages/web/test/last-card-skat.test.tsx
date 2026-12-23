// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BAUERN_RULES, ISKO_RULES, bauernBotAction, createRng, skatBotAction } from '@doppelkopf/skat-engine';
import { BauernScreen } from '../src/games/skat/BauernScreen';
import { SkatScreen } from '../src/games/skat/SkatScreen';
import { SkatHostCore, newOnlineSkatTable } from '../src/games/skat/skat-online';
import { type BauernTable, type SkatTable, bauernAct, bauernLastCard, humanSeat, newBauernTable, newSkatTable, skatAct, skatLastCard } from '../src/games/skat/skat-table';
import type { HostRoom } from '../src/net/room';
import { LAST_CARD_MS } from '../src/table-logic';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Spielt mit dem einfachen Bot, bis Tischspieler 0 am Zug ist und noch `cards` Karten hat; sonst nächster Seed. */
function skatUntil<T extends SkatTable>(make: (seed: number) => T, cards: number): T {
  for (let seed = 1; seed < 60; seed++) {
    let t = make(seed);
    const rng = createRng(seed);
    const h = humanSeat(t);
    if (h < 0) continue;
    while (t.game.phase !== 'finished') {
      const g = t.game;
      if (g.phase === 'playing' && g.turn === h && g.hands[h]!.length === cards) return t;
      const seats = [g.turn!, ...g.hands.map((_, s) => s)] as (typeof h)[];
      const a = seats.map((s) => skatBotAction(g, s, 'leicht', rng)).find(Boolean)!;
      t = { ...t, ...skatAct(t, a) };
    }
  }
  throw new Error('Stand nicht erreicht');
}
function bauernUntil(cards: number): BauernTable {
  let t = newBauernTable(BAUERN_RULES, 'leicht', 3, 4);
  const rng = createRng(4);
  while (t.game.phase !== 'finished') {
    const g = t.game;
    const left = g.stacks[0]!.flatMap((s) => [s.top, s.bottom]).filter(Boolean).length;
    if (g.phase === 'playing' && g.turn === 0 && left === cards) return t;
    t = bauernAct(t, (bauernBotAction(g, g.turn!, 'leicht', rng) ?? bauernBotAction(g, 0, 'leicht', rng))!);
  }
  throw new Error('Stand nicht erreicht');
}
const local = (seed: number) => newSkatTable({ rules: ISKO_RULES, rounds: 2, levels: ['leicht', 'leicht'] }, seed);
const online = (seed: number) => newOnlineSkatTable(['Till', 'Anna'], { rules: ISKO_RULES, rounds: 2, level: 'leicht' }, seed, 0);
const played = (t: { game: { actions: readonly { type: string; seat?: number }[] } }, seat: number) => t.game.actions.filter((a) => a.type === 'play' && a.seat === seat).length;

let root: Root | null = null;
beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  vi.useRealTimers();
});
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

function mount<T>(start: T, view: (t: T, set: (t: T) => void, paused: boolean) => React.ReactElement) {
  const out = { table: start };
  function View({ paused }: { paused: boolean }) {
    const [t, set] = useState(start);
    out.table = t;
    return view(t, set, paused);
  }
  root = createRoot(document.createElement('div'));
  const render = (paused: boolean) => act(() => root!.render(<View paused={paused} />));
  return { out, render };
}
const noop = () => {};
const skatView = (t: SkatTable, set: (t: SkatTable) => void, paused: boolean) => <SkatScreen table={t} setTable={set} deck="franzoesisch" paused={paused} onNew={noop} onSheet={noop} onHelp={noop} />;
const bauernView = (t: BauernTable, set: (t: BauernTable) => void, paused: boolean) => <BauernScreen table={t} setTable={set} deck="franzoesisch" paused={paused} onNew={noop} />;

describe('Letzte Karte von selbst legen: Skat', () => {
  it('erst nach der Wartezeit und nicht bei offenem Dialog', () => {
    const t = skatUntil(local, 1);
    const h = humanSeat(t);
    const { out, render } = mount(t, skatView);
    render(true);
    wait(LAST_CARD_MS * 3);
    expect(played(out.table, h)).toBe(9);
    render(false);
    wait(LAST_CARD_MS - 1);
    expect(played(out.table, h)).toBe(9);
    wait(1);
    expect(played(out.table, h)).toBe(10);
  });

  it('mit zwei Karten wartet der Tisch weiter', () => {
    const t = skatUntil(local, 2);
    expect(skatLastCard(t)).toBeNull();
    const { out, render } = mount(t, skatView);
    render(false);
    wait(LAST_CARD_MS * 3);
    expect(played(out.table, humanSeat(t))).toBe(8);
  });

  it('online beim Gastgeber und am Server, unabhängig vom Tempo', () => {
    const t = skatUntil(online, 1);
    const h = humanSeat(t);
    const room = { names: () => ['Till', 'Anna'], setHandlers: noop, sendState: noop, dealt: () => false, isOnline: () => true, started: true } as unknown as HostRoom;
    const core = new SkatHostCore(room, t);
    core.tempo = 0.35;
    core.changed();
    vi.advanceTimersByTime(LAST_CARD_MS - 1);
    expect(played(core.table, h)).toBe(9);
    vi.advanceTimersByTime(1);
    expect(played(core.table, h)).toBe(10);
    core.stop();
  });
});

describe('Letzte Karte von selbst legen: Bauernskat', () => {
  it('erst nach der Wartezeit', () => {
    const { out, render } = mount(bauernUntil(1), bauernView);
    render(false);
    wait(LAST_CARD_MS - 1);
    expect(played(out.table, 0)).toBe(15);
    wait(1);
    expect(played(out.table, 0)).toBe(16);
  });

  it('mit zwei Karten wartet der Tisch weiter', () => {
    const t = bauernUntil(2);
    expect(bauernLastCard(t)).toBeNull();
    const { out, render } = mount(t, bauernView);
    render(false);
    wait(LAST_CARD_MS * 3);
    expect(played(out.table, 0)).toBe(14);
  });
});
