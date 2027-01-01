// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyAction, createRng, endEarly, randomBotAction } from '@doppelkopf/engine';
import { GameScreen } from '../src/components/GameScreen';
import { DEFAULT_PREFS } from '../src/prefs';
import { type Table, newTable } from '../src/table-logic';
import { type TableControl, useTable } from '../src/useTable';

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

/** Partie nach vier Spielen: Das vierte ist gespielt, die Abrechnung steht offen. */
function afterFourth(players?: 'zwei Menschen'): Table {
  const t = newTable('Till', 4, 1);
  const rng = createRng(1);
  let game = t.game;
  while (game.phase !== 'finished') game = applyAction(game, randomBotAction(game, rng, { reservationRate: 0 })!);
  const list = players ? t.session.players.map((p, i) => (i === 1 ? { name: 'Anna', computer: false } : p)) : t.session.players;
  return { ...t, game, session: { ...t.session, players: list, dealsDone: 3 } };
}

describe('Aufhören in der Abrechnung', () => {
  let ctl: TableControl;
  function Live({ t, over }: { t: Table; over?: Partial<TableControl> }) {
    ctl = { ...useTable(() => t, { blockMs: 0, paused: true, persist: false }), ...over };
    return <GameScreen ctl={ctl} prefs={DEFAULT_PREFS} paused tools={null} onNewRound={() => {}} />;
  }
  const show = (t: Table, over?: Partial<TableControl>) => {
    root = createRoot(document.body.appendChild(document.createElement('div')));
    act(() => root!.render(<Live t={t} over={over} />));
  };
  /** Knopf im obersten Dialog (im Zahnrad-Menü heißt einer genauso). */
  const button = (text: string) => [...[...document.querySelectorAll('[role=dialog]')].at(-1)!.querySelectorAll('button')].find((b) => b.textContent!.startsWith(text));
  const press = (text: string) => act(() => button(text)!.click());

  it('allein mit Computern: Es wird nicht weitergegeben, und die Partie endet nach vier Runden', () => {
    show(afterFourth());
    press('Ich möchte aufhören');
    expect(ctl.table.game.phase).toBe('finished');
    expect(ctl.table.session.dealsDone).toBe(3);
    expect(button('Nach dieser Runde')).toBeUndefined();
    // Der Umlauf ist mit diesem Spiel voll.
    expect(button('Nach vollem Umlauf')).toBeUndefined();
    press('Jetzt beenden');
    expect(ctl.table.session).toMatchObject({ finished: true, dealsDone: 4 });
  });

  it('„Weiterspielen“ führt zurück zur Abrechnung', () => {
    show(afterFourth());
    press('Ich möchte aufhören');
    press('Weiterspielen');
    expect(ctl.table.session).toMatchObject({ finished: false, dealsDone: 3 });
    press('Nächste Runde');
    expect(ctl.table.session.dealsDone).toBe(4);
    expect(ctl.table.game.phase).not.toBe('finished');
  });

  it('mit mehreren Menschen: gleich zur Abstimmung, die Kopfzeile bleibt bei Runde 4', () => {
    show(afterFourth('zwei Menschen'));
    press('Ich möchte aufhören');
    // Wunsch und „weiter“ in einem Schritt: Es wird abgestimmt und nicht gegeben.
    expect(ctl.table.pendingVote).toBe(true);
    expect(document.querySelector('header .info span')!.textContent).toBe('Runde 4 von 16');
  });

  it('allein als Mitspieler an einem Online-Tisch: Der Wunsch geht an den Tisch', () => {
    const toggleQuitRequest = vi.fn();
    const continueSession = vi.fn();
    show(afterFourth(), { remote: true, toggleQuitRequest, continueSession });
    press('Ich möchte aufhören');
    expect(toggleQuitRequest).toHaveBeenCalledOnce();
    expect(continueSession).toHaveBeenCalledOnce();
  });
});
