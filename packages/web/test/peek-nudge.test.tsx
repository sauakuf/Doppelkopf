// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { applyAction, simpleBotAction } from '@doppelkopf/engine';
import { Trick } from '../src/components/TrickArea';
import { type Table, actorOf, newTable } from '../src/table-logic';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Ein Stich ist fertig, im nächsten liegt schon eine Karte. */
function secondTrick(): Table {
  const t = newTable('Till', 1, 5);
  let g = t.game;
  for (let i = 0; i < 100 && !(g.tricks.length === 1 && g.currentTrick?.plays.length); i++) g = applyAction(g, simpleBotAction(g, actorOf(g)!)!);
  return { ...t, game: g };
}

let root: Root;
const box = document.createElement('div');
beforeEach(() => {
  vi.useFakeTimers();
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

it('„Zurück zum Stich“ pulsiert erst nach 10 Sekunden und nach dem Zurückgehen nicht mehr', () => {
  act(() => root.render(<Trick table={secondTrick()} highlight={false} />));
  const button = () => box.querySelector<HTMLButtonElement>('.peek')!;
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  const pulses = () => button().classList.contains('nudge-weiter');

  wait(20_000);
  expect(button().textContent).toBe('Letzten Stich ansehen');
  expect(pulses()).toBe(false);

  act(() => button().click());
  expect(button().textContent).toBe('Zurück zum Stich');
  wait(9_999);
  expect(pulses()).toBe(false);
  wait(1);
  expect(pulses()).toBe(true);

  act(() => button().click());
  expect(pulses()).toBe(false);
  act(() => button().click());
  expect(pulses()).toBe(false);
});
