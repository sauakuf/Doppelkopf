// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { applyAction, simpleBotAction, totalDeals } from '@doppelkopf/engine';
import { loadArchive } from '../src/persist';
import { type Table, actorOf, advance, atLastGame, canAddCircle, newTable, useTable } from '../src/useTable';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function finishGame(t: Table): Table {
  let g = t.game;
  while (g.phase !== 'finished') g = applyAction(g, simpleBotAction(g, actorOf(g)!)!);
  return { ...t, game: g };
}
/** Spielt bis zur Abrechnung des letzten Spiels. */
function toLast(t: Table): Table {
  for (let i = 0; i < 60; i++) {
    t = finishGame(t);
    if (atLastGame(t)) return t;
    t = advance(t, 100 + i);
  }
  throw new Error('Rundenende nicht erreicht');
}

let root: Root;
beforeEach(() => {
  localStorage.clear();
  root = createRoot(document.createElement('div'));
});
afterEach(() => act(() => root.unmount()));

it('allein: nach dem letzten Spiel beliebig oft vier weitere Runden, jede Partie einmal im Archiv', () => {
  let ctl!: ReturnType<typeof useTable>;
  const seen: boolean[] = [];
  const first = toLast(newTable('Du', 1, 23));
  function View() {
    ctl = useTable(() => first, { blockMs: 0, paused: true });
    seen.push(ctl.table.session.finished && !ctl.playingOn);
    return null;
  }
  act(() => root.render(<View />));
  for (let n = 1; n <= 3; n++) {
    const deals = totalDeals(ctl.table.session);
    expect(canAddCircle(ctl.table)).toBe(true);
    act(() => ctl.more(1));
    expect(ctl.table.session.finished).toBe(false);
    expect(totalDeals(ctl.table.session)).toBe(deals + 4);
    expect(ctl.table.game.phase).not.toBe('finished');
    expect(loadArchive()).toHaveLength(n);
    act(() => ctl.replace(toLast(ctl.table)));
  }
  // Dazwischen war nie ein Ende zu sehen.
  expect(seen).not.toContain(true);
  act(() => ctl.continueSession());
  expect(ctl.table.session.finished).toBe(true);
  expect(ctl.playingOn).toBe(false);
  expect(loadArchive()).toHaveLength(4);
  expect(loadArchive().reduce((sum, a) => sum + a.games, 0)).toBe(ctl.table.session.games.length);
});

it('nicht mitten in der Partie und nicht, wenn das Aufhören schon beschlossen ist', () => {
  const t = finishGame(newTable('Du', 4, 23));
  expect(canAddCircle(t)).toBe(false);
  const last = toLast(newTable('Du', 1, 23));
  expect(canAddCircle({ ...last, session: { ...last.session, endAfterDeals: 4 } })).toBe(false);
});
