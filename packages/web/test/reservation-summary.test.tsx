// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type GameState, type Reservation, type Seat, applyAction, armutCardCount, cardId, legalPlays, simpleBotAction } from '@doppelkopf/engine';
import { AnnounceLog } from '../src/components/AnnounceLog';
import { ReservationSummary, useReservationSummary } from '../src/components/ReservationSummary';
import { Badges } from '../src/components/Seats';
import { HostCore } from '../src/net/host-core';
import { redactGame } from '../src/net/redact';
import type { HostRoom } from '../src/net/room';
import { REVEAL_MS, type Table, actorOf, allDeclared, botDelay, laidCount, newOnlineTable, newTable } from '../src/table-logic';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Alle melden der Reihe nach; wer in `says` steht, sagt das, die anderen „gesund“. `last`: bis der Letzte dran ist. */
function declare(t: Table, says: Partial<Record<number, Reservation>>, last = false): Table {
  let g = t.game;
  while (g.phase === 'reservations' && !(last && g.reservations.filter((r) => r === null).length === 1)) {
    g = applyAction(g, { type: 'declare', seat: g.turn!, reservation: says[g.turn!] ?? { type: 'gesund' } });
  }
  return { ...t, game: g };
}
const play = (g: GameState): GameState => applyAction(g, { type: 'play', seat: g.turn!, card: cardId(legalPlays(g)[0]!) });

const base = newTable('Du', 1, 5);
const [a, b] = ([0, 1, 2, 3] as Seat[]).filter((s) => s !== base.human) as [Seat, Seat, Seat];
// Zwei Soli: Das des weiter vorn Sitzenden wird gespielt, das andere ist überstimmt.
const two = declare(base, { [a]: { type: 'solo', kind: 'damen' }, [b]: { type: 'solo', kind: 'buben' } });
const contract = two.game.contract!;
const winner = contract.type === 'solo' ? contract.soloist : -1;
const loser = winner === a ? b : a;

describe('Schilder und Liste', () => {
  const badges = (seat: Seat) => renderToStaticMarkup(<Badges g={two.game} seat={seat} viewer={two.human} />);

  it('das gespielte Solo ist aufgedeckt, das überstimmte bleibt nur „Vorbehalt“', () => {
    expect(badges(winner as Seat)).toMatch(/Damensolo|Bubensolo/);
    expect(badges(loser)).toContain('Vorbehalt');
    expect(badges(loser)).not.toMatch(/Damensolo|Bubensolo/);
    expect(badges(two.human)).toContain('gesund');
  });

  it('die Ansagenliste nennt den überstimmten Vorbehalt, ohne ihn zu verraten', () => {
    const html = renderToStaticMarkup(<AnnounceLog table={two} />);
    expect(html.match(/überstimmt/g)).toHaveLength(1);
    expect(html.match(/Damensolo|Bubensolo/g)).toHaveLength(1);
  });

  it('die Übersicht zeigt alle vier Meldungen', () => {
    const html = renderToStaticMarkup(<ReservationSummary table={two} onClose={() => {}} />);
    expect(html.match(/class="line"/g)).toHaveLength(4);
    expect(html.match(/>gesund</g)).toHaveLength(2);
    expect(html.match(/>Vorbehalt</g)).toHaveLength(1);
  });

  it('unter dem Solo steht, ob es ein Pflicht- oder Lustsolo ist, aber nur mit der Regel Pflichtsolo', () => {
    const html = (pflichtsolo: boolean, pflicht: boolean) => {
      const g = two.game;
      if (g.contract?.type !== 'solo') throw new Error('kein Solo');
      const game: GameState = { ...g, contract: { ...g.contract, pflicht }, config: { ...g.config, rules: { ...g.config.rules, pflichtsolo } } };
      return renderToStaticMarkup(<ReservationSummary table={{ ...two, game }} onClose={() => {}} />);
    };
    expect(html(true, true).match(/Pflichtsolo|Lustsolo/g)).toEqual(['Pflichtsolo']);
    expect(html(true, false).match(/Pflichtsolo|Lustsolo/g)).toEqual(['Lustsolo']);
    expect(html(false, false)).not.toMatch(/Pflichtsolo|Lustsolo/);
  });
});

describe('Trumpfzahl unter „Armut“', () => {
  it.each([
    ['mit 0 Trümpfen', 0, false],
    ['mit 1 Trumpf', 1, false],
    ['mit 3 Trümpfen', 3, false],
    ['mit 4 Trümpfen', 4, true],
    ['mit höchstens 3 Trümpfen', 3, true],
  ])('%s (%i Karten, auffüllen: %s), auch für Mitspieler online', (text, cardCount, armutFill) => {
    const g: GameState = {
      ...two.game,
      phase: 'armut-angebot',
      contract: { type: 'armut', poor: a, partner: null, cardCount },
      config: { ...two.game.config, rules: { ...two.game.config.rules, armutFill } },
    };
    for (const game of [g, redactGame(g, two.human)]) {
      const html = renderToStaticMarkup(<ReservationSummary table={{ ...two, game }} onClose={() => {}} />);
      expect(html.match(/<small>.*?<\/small>/g)).toEqual([`<small>${text}</small>`]);
      expect(html).toContain(`>Armut</span><small>${text}`);
    }
  });
});

describe('Hochzeit nimmt die Armut', () => {
  /** Tisch, an dem ein Computer mit beiden Kreuz Damen die Armut eines anderen nimmt. */
  function taken(says: Reservation): { t: Table; taker: Seat; poor: Seat } {
    for (let seed = 1; ; seed++) {
      const t = newTable('Du', 1, seed);
      const taker = ((t.human + 1) % 4) as Seat;
      const poor = ((t.human + 2) % 4) as Seat;
      if (t.game.hands[taker]!.filter((c) => c.suit === 'kreuz' && c.rank === 'D').length < 2 || armutCardCount(t.game.hands[poor]!, t.game.config.rules) === null) continue;
      let g = declare(t, { [taker]: says, [poor]: { type: 'armut' } }).game;
      g = applyAction(g, simpleBotAction(g, poor)!);
      while (g.phase === 'armut-angebot') g = applyAction(g, { type: 'armut-answer', seat: g.turn!, accept: g.turn === taker });
      return { t: { ...t, game: g }, taker, poor };
    }
  }
  const html = (g: GameState, seat: Seat, viewer: Seat) => renderToStaticMarkup(<Badges g={g} seat={seat} viewer={viewer} />);

  it('„Vorbehalt“ bleibt neben „nimmt Armut“ stehen, ohne die Hochzeit zu nennen, auch online', () => {
    const { t, taker, poor } = taken({ type: 'hochzeit' });
    for (const g of [t.game, redactGame(t.game, t.human)]) {
      expect(html(g, taker, t.human)).toMatch(/>Vorbehalt<.*>nimmt Armut</);
      expect(html(g, taker, t.human)).not.toContain('Hochzeit');
      expect(html(g, poor, t.human)).not.toContain('Vorbehalt');
      expect(renderToStaticMarkup(<ReservationSummary table={{ ...t, game: g }} onClose={() => {}} />)).toMatch(/>Vorbehalt<.*>nimmt Armut</);
    }
  });

  it('wer gesund war, bekommt kein Schild „Vorbehalt“', () => {
    const { t, taker } = taken({ type: 'gesund' });
    expect(html(t.game, taker, t.human)).toContain('nimmt Armut');
    expect(html(t.game, taker, t.human)).not.toContain('Vorbehalt');
  });
});

let root: Root | null = null;
beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  vi.useRealTimers();
});

describe('Übersicht in der Tischmitte', () => {
  function mount(t: Table) {
    const out: { s?: ReturnType<typeof useReservationSummary> } = {};
    function View({ table }: { table: Table }) {
      out.s = useReservationSummary(table, true);
      return null;
    }
    root = createRoot(document.createElement('div'));
    const show = (table: Table) => act(() => root!.render(<View table={table} />));
    show(t);
    return { open: () => out.s!.open, close: () => act(() => out.s!.close()), show };
  }
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  /** Ein Tisch, an dem jemand anders die erste Karte legt. */
  const others = declare(base, {}, true);
  const done = declare(others, {});
  const foreign: Table = { ...done, human: ((done.game.turn! + 3) % 4) as Seat };
  const before: Table = { ...others, human: foreign.human };

  it('bleibt nach der ersten Karte, bis 5 Sekunden um sind', () => {
    const s = mount(before);
    expect(s.open()).toBe(false);
    s.show(foreign);
    expect(s.open()).toBe(true);
    s.show({ ...foreign, game: play(foreign.game) });
    wait(REVEAL_MS - 1);
    expect(s.open()).toBe(true);
    wait(1);
    expect(s.open()).toBe(false);
  });

  it('bleibt ohne Karte auch länger stehen und schließt beim Antippen', () => {
    const s = mount(before);
    s.show(foreign);
    wait(REVEAL_MS * 3);
    expect(s.open()).toBe(true);
    s.close();
    expect(s.open()).toBe(false);
  });

  it('die eigene Karte schließt sie sofort; nach dem Neuladen verdeckt sie keinen Stich', () => {
    const mine: Table = { ...done, human: done.game.turn! };
    const s = mount({ ...others, human: mine.human });
    s.show(mine);
    s.show({ ...mine, game: play(mine.game) });
    expect(s.open()).toBe(false);
    act(() => root!.unmount());
    expect(mount({ ...foreign, game: play(foreign.game) }).open()).toBe(false);
  });
});

describe('Computer warten mit der ersten Karte', () => {
  it('nur vor der ersten Karte', () => {
    const g = declare(base, {}).game;
    expect(botDelay(g, 'schnell', 0, 1000, 6000)).toBe(5150);
    expect(botDelay(play(g), 'schnell', 0, 1000, 6000)).toBeLessThan(1000);
  });

  it('am Server-Tisch', () => {
    let now = 0;
    let timer: { fn: () => void; at: number } | null = null;
    const clock = { now: () => now, set: (fn: () => void, ms: number) => (timer = { fn, at: now + ms }), clear: () => void (timer = null) };
    const room = { names: () => ['A', 'B'], setHandlers: () => {}, sendState: () => {}, dealt: () => false, isOnline: () => true, started: true } as unknown as HostRoom;
    const core = new HostCore(room, newOnlineTable(['A', 'B'], 1, 5), clock);
    let at = -1;
    for (let i = 0; i < 50 && laidCount(core.table.game) === 0; i++) {
      const g = core.table.game;
      if (allDeclared(g) && at < 0) at = now;
      if (timer) {
        const t: { fn: () => void; at: number } = timer;
        timer = null;
        now = t.at;
        t.fn();
      } else {
        const seat = actorOf(g)!;
        const action = g.phase === 'reservations' ? ({ type: 'declare', seat, reservation: { type: 'gesund' } } as const) : ({ type: 'play', seat, card: cardId(legalPlays(g)[0]!) } as const);
        (core as unknown as { set: (t: Table) => void }).set({ ...core.table, game: applyAction(g, action) });
        if (action.type === 'play') return expect(at).toBeGreaterThanOrEqual(0); // ein Mensch kommt raus: er darf sofort
      }
    }
    expect(now - at).toBeGreaterThanOrEqual(REVEAL_MS);
  });
});
