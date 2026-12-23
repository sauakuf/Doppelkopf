// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyAction, simpleBotAction } from '@doppelkopf/engine';
import { HostCore } from '../src/net/host-core';
import type { HostRoom } from '../src/net/room';
import { LAST_CARD_MS, type Table, actorOf, lastCardPlay, newOnlineTable, newTable, onlineRules } from '../src/table-logic';
import { type TableOptions, useTable } from '../src/useTable';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Spielt mit dem einfachen Bot, bis der Mensch (Sitz `human`) am Zug ist und noch `cards` Karten hat. */
function until(t: Table, cards: number): Table {
  let g = t.game;
  for (let i = 0; i < 500 && g.phase !== 'finished'; i++) {
    const seat = actorOf(g)!;
    if (g.phase === 'playing' && seat === t.human && g.hands[seat]!.length === cards) return { ...t, game: g };
    g = applyAction(g, simpleBotAction(g, seat)!);
  }
  throw new Error('Stand nicht erreicht');
}

const played = (t: Table) => t.game.actions.filter((a) => a.type === 'play' && a.seat === t.human).length;

let root: Root | null = null;
beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  vi.useRealTimers();
});

function mount(t: Table, opts: Partial<TableOptions> = {}) {
  const out: { ctl?: ReturnType<typeof useTable> } = {};
  function View(p: Partial<TableOptions>) {
    out.ctl = useTable(() => t, { blockMs: 0, paused: false, persist: false, ...p });
    return null;
  }
  root = createRoot(document.createElement('div'));
  const render = (p: Partial<TableOptions>) => act(() => root!.render(<View {...p} />));
  render(opts);
  return { out, render };
}
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

describe('Letzte Karte von selbst legen', () => {
  it('lastCardPlay nur mit genau einer Karte', () => {
    const one = until(newTable('Till', 1, 5), 1);
    expect(lastCardPlay(one.game)).toMatchObject({ type: 'play', seat: one.human });
    expect(lastCardPlay(until(newTable('Till', 1, 5), 2).game)).toBeNull();
    expect(lastCardPlay(newTable('Till', 1, 5).game)).toBeNull();
  });

  it('am eigenen Gerät: erst nach der Wartezeit', () => {
    const t = until(newTable('Till', 1, 5), 1);
    const { out } = mount(t);
    wait(LAST_CARD_MS - 1);
    expect(played(out.ctl!.table)).toBe(played(t));
    wait(1);
    expect(played(out.ctl!.table)).toBe(played(t) + 1);
  });

  it('mit zwei Karten wartet der Tisch weiter', () => {
    const t = until(newTable('Till', 1, 5), 2);
    const { out } = mount(t);
    wait(LAST_CARD_MS * 5);
    expect(played(out.ctl!.table)).toBe(played(t));
  });

  it('nicht bei offenem Dialog; danach beginnt die Wartezeit neu', () => {
    const t = until(newTable('Till', 1, 5), 1);
    const { out, render } = mount(t, { paused: true });
    wait(LAST_CARD_MS * 5);
    expect(played(out.ctl!.table)).toBe(played(t));
    render({ paused: false });
    wait(LAST_CARD_MS);
    expect(played(out.ctl!.table)).toBe(played(t) + 1);
  });

  it('im Tutorial abgeschaltet', () => {
    const t = until(newTable('Till', 1, 5), 1);
    const { out } = mount(t, { autoLastCard: false });
    wait(LAST_CARD_MS * 5);
    expect(played(out.ctl!.table)).toBe(played(t));
  });

  it.each([0, 30])('am Server-Tisch (Zeitlimit %i s)', (limit) => {
    const t = until(newOnlineTable(['A', 'B'], 1, 5, { rules: onlineRules([], limit) }), 1);
    const room = { names: () => ['A', 'B'], setHandlers: () => {}, sendState: () => {}, dealt: () => false, isOnline: () => true, started: true } as unknown as HostRoom;
    const core = new HostCore(room, t, { set: (f, ms) => setTimeout(f, ms), clear: (id) => clearTimeout(id as number), now: () => Date.now() });
    vi.advanceTimersByTime(LAST_CARD_MS - 1);
    expect(played(core.table)).toBe(played(t));
    vi.advanceTimersByTime(1);
    expect(played(core.table)).toBe(played(t) + 1);
    core.stop();
  });
});
