// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { endEarly } from '@doppelkopf/engine';
import { GameScreen } from '../src/components/GameScreen';
import { DEFAULT_PREFS } from '../src/prefs';
import { type Table, newTable } from '../src/table-logic';
import { useTable } from '../src/useTable';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
beforeEach(() => {
  Element.prototype.scrollTo ??= () => {};
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

function Game({ t }: { t: Table }) {
  const ctl = useTable(() => t, { blockMs: 0, paused: true, persist: false });
  return <GameScreen ctl={ctl} prefs={DEFAULT_PREFS} paused tools={null} onNewRound={() => {}} />;
}

/** Kopfzeile einer Partie über 16 Spiele, in der nach `done` Spielen im laufenden Spiel ein Ende gewählt wird. */
function header(done: number, choice?: 'sofort' | 'volle-runden'): string {
  const t = newTable('Till', 4, 1);
  const s = { ...t.session, dealsDone: done };
  const box = document.body.appendChild(document.createElement('div'));
  root = createRoot(box);
  act(() => root!.render(<Game t={{ ...t, session: choice ? endEarly(s, choice, true) : s }} />));
  return box.querySelector('header .info span')!.textContent!;
}

describe('Rundenzahl in der Kopfzeile', () => {
  it.each([
    ['ohne Aufhören-Wunsch', 4, undefined, 'Runde 5 von 16'],
    ['letzte Runde, voller Umlauf: nichts fällt weg', 15, 'volle-runden', 'Runde 16 von 16'],
    ['letzte Runde, sofort: nichts fällt weg', 15, 'sofort', 'Runde 16 von 16'],
    ['voller Umlauf', 4, 'volle-runden', 'Runde 5 von 8 (statt 16)'],
    ['sofort: die laufende Runde zählt mit', 13, 'sofort', 'Runde 14 von 14 (statt 16)'],
  ] as const)('%s', (_, done, choice, text) => {
    expect(header(done, choice)).toBe(text);
  });
});
