// @vitest-environment jsdom
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type GameAction, type GameState, type HochzeitFinding, type Reservation, type Seat, applyAction, simpleBotAction } from '@doppelkopf/engine';
import { tableNews } from '../src/a11y';
import { FindingChoice, Reservations } from '../src/components/Reservations';
import { Badges } from '../src/components/Seats';
import { gameNews } from '../src/hooks';
import { contractLabel } from '../src/labels';
import { redactGame } from '../src/net/redact';
import { compareGames, scriptedMove } from '../src/saved-hands';
import { sharedFromTable } from '../src/share';
import { type Table, actorOf, allDeclared, newTable } from '../src/table-logic';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Tisch, an dem der Mensch beide Kreuz Damen hat. */
const bride = ((): Table => {
  for (let seed = 1; ; seed++) {
    const t = newTable('Du', 4, seed);
    if (t.game.hands[t.human]!.filter((c) => c.suit === 'kreuz' && c.rank === 'D').length === 2) return t;
  }
})();
const me = bride.human;
const ask: Reservation = { type: 'hochzeit', ask: true };
const declareAll = (own: Reservation, other?: Reservation): GameState => {
  let g = bride.game;
  while (g.phase === 'reservations') g = applyAction(g, { type: 'declare', seat: g.turn!, reservation: g.turn === me ? own : other && g.turn === (me + 1) % 4 ? other : { type: 'gesund' } });
  return g;
};
const pick = (g: GameState, finding: HochzeitFinding) => applyAction(g, { type: 'hochzeit-finding', seat: me, finding });
const finish = (g: GameState): GameState => {
  while (g.phase !== 'finished') g = applyAction(g, simpleBotAction(g, actorOf(g) as Seat)!);
  return g;
};

describe('Findungsstich', () => {
  let root: Root;
  let box: HTMLElement;
  const buttons = () => [...box.querySelectorAll('button')];
  beforeEach(() => {
    box = document.body.appendChild(document.createElement('div'));
    root = createRoot(box);
  });
  afterEach(() => {
    act(() => root.unmount());
    box.remove();
  });

  it('„Hochzeit“ meldet sofort und fragt noch nichts', () => {
    let g = bride.game;
    while (g.turn !== me) g = applyAction(g, { type: 'declare', seat: g.turn!, reservation: { type: 'gesund' } });
    const onPick = vi.fn();
    act(() => root.render(<Reservations table={{ ...bride, game: g }} onPick={onPick} />));
    act(() => buttons().find((b) => b.textContent === 'Hochzeit')!.click());
    expect(onPick).toHaveBeenCalledExactlyOnceWith(ask);
    expect(box.textContent).not.toContain('Fehlstich');
  });

  it('danach stehen die drei Möglichkeiten zur Wahl', () => {
    const onPick = vi.fn();
    act(() => root.render(<FindingChoice onPick={onPick} />));
    expect(buttons().map((b) => b.textContent)).toEqual(['irgendeinen Stich', 'einen Fehlstich', 'einen Trumpfstich']);
    act(() => buttons()[1]!.click());
    expect(onPick).toHaveBeenCalledExactlyOnceWith('fehl');
  });

  it('solange gewählt wird, nennt der Tisch die Hochzeit, aber keinen Stich', () => {
    const g = declareAll(ask);
    const name = (s: number) => `S${s}`;
    expect(actorOf(g)).toBe(me);
    expect(allDeclared(g)).toBe(false);
    expect(gameNews(g, name)).toBeNull();
    expect(contractLabel(g.contract, name)).toBe(`Hochzeit von S${me}`);
    const other = ((me + 1) % 4) as Seat;
    const badge = renderToStaticMarkup(<Badges g={redactGame(g, other)} seat={me} viewer={other} />);
    expect(badge).toContain('>Hochzeit<');
    const done = pick(g, 'fehl');
    expect(allDeclared(done)).toBe(true);
    expect(gameNews(done, name)).toContain('ersten Fehlstich');
    const { snap } = tableNews(null, { ...bride, game: g });
    expect(snap.myTurn).toContain('Welcher Stich');
    expect(tableNews(snap, { ...bride, game: done }).news.map((n) => n.text).join(' ')).toContain('ersten Fehlstich');
  });

  it('überstimmt: keine Frage', () => {
    const g = declareAll(ask, { type: 'solo', kind: 'damen' });
    expect(g.phase).toBe('playing');
    expect(g.contract).toMatchObject({ type: 'solo' });
  });
});

describe('Gespeicherte Blätter mit Hochzeit', () => {
  const shared = (g: GameState) => sharedFromTable({ ...bride, game: finish(g) });
  /** Spielt nach, der Mensch meldet wie `opening` und legt dieselben Karten. */
  const replay = (script: readonly GameAction[], opening: GameState) => {
    let s = opening;
    let free = 0;
    while (s.phase !== 'finished') {
      const auto = scriptedMove(s, script, me);
      const plays = (list: readonly GameAction[]) => list.filter((a) => a.type === 'play' && a.seat === me);
      if (!auto && actorOf(s) !== me) free++;
      s = applyAction(s, auto ?? (actorOf(s) === me ? plays(script)[plays(s.actions).length]! : simpleBotAction(s, actorOf(s) as Seat)!));
    }
    return { free, actions: s.actions };
  };

  it('alte Aufzeichnung mit Stich in der Meldung, neue mit eigenem Zug: derselbe Verlauf', () => {
    const old = shared(declareAll({ type: 'hochzeit', finding: 'fehl' }));
    const { free, actions } = replay(old.actions, pick(declareAll(ask), 'fehl'));
    expect(free).toBe(0);
    expect(compareGames(old, actions).turn).toBeNull();
  });

  it('ein anderer Findungsstich wird genannt', () => {
    const old = shared(pick(declareAll(ask), 'fehl'));
    expect(compareGames(old, finish(pick(declareAll(ask), 'trumpf')).actions).turn).toMatch(/^Schon bei der Meldung: .*Trumpfstich.*Fehlstich/);
  });

  it('überstimmte Hochzeit: Der früher genannte Stich spielt keine Rolle', () => {
    const solo: Reservation = { type: 'solo', kind: 'damen' };
    const old = shared(declareAll({ type: 'hochzeit', finding: 'fehl' }, solo));
    const { free, actions } = replay(old.actions, declareAll(ask, solo));
    expect(free).toBe(0);
    expect(compareGames(old, actions).turn).toBeNull();
  });
});
