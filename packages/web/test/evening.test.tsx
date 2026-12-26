// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { type GameState, SEATS, type SessionState, applyAction, botAction, simpleBotAction, type Seat } from '@doppelkopf/engine';
import { EveningDialog } from '../src/components/EveningView';
import { FinalBroad } from '../src/components/FinalBroad';
import { Final } from '../src/components/Results';
import { type Facts, eveningCurve, eveningFacts, eveningTitles, hasEvening, leaders, turningPoints, turningText } from '../src/evening';
import { actorOf, advance, newTable, type Table } from '../src/useTable';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function playAll(t: Table, bots = false): Table {
  for (let i = 0; !t.session.finished; i++) {
    let g: GameState = t.game;
    while (g.phase !== 'finished') g = applyAction(g, bots ? SEATS.map((x) => botAction(g, x, 'leicht')).find(Boolean)! : simpleBotAction(g, actorOf(g) as Seat)!);
    t = advance({ ...t, game: g }, 500 + i);
  }
  return t;
}
const evening = playAll(newTable('Du', 4, 11), true);

/** Nur, was Kurve und Wendepunkte brauchen: Punkte je Spiel (Teilnehmer = Sitz). */
const session = (scores: number[][], extra: Partial<SessionState> = {}): SessionState =>
  ({
    players: ['Du', 'Anna', 'Ben', 'Cleo'].map((name) => ({ name, computer: false })),
    games: scores.map((x) => ({ seatPlayers: [0, 1, 2, 3], report: { result: { scoring: x.some(Boolean) ? 'normal' : 'kein-spiel', scores: x } } })),
    totals: [0, 1, 2, 3].map((p) => scores.reduce((a, x) => a + x[p]!, 0)),
    ...extra,
  }) as unknown as SessionState;
const name = (p: number) => ['Du', 'Anna', 'Ben', 'Cleo'][p]!;

describe('Punktekurve', () => {
  it('beginnt bei 0 und endet genau beim Endstand, auch mit Pflichtsolo-Ausgleich', () => {
    const { lines, xLabels } = eveningCurve(evening.session);
    lines.forEach((l, p) => {
      expect(l[0]!.y).toBe(0);
      expect(l).toHaveLength(xLabels.length);
      expect(l.at(-1)!.y).toBeCloseTo(evening.session.totals[p]!);
    });
    const paid = eveningCurve(session([[1, 1, -1, -1]], { totals: [-2, 2, 0, 0] }));
    expect(paid.xLabels).toEqual(['Start', 'Spiel 1', 'Pflichtsolo-Ausgleich']);
    expect(paid.lines[0]!.at(-1)).toEqual({ x: 2, y: -2, note: '-3' });
  });
});

describe('Wendepunkte', () => {
  it('findet das Spiel, ohne das jemand anderes gewonnen hätte', () => {
    const s = session([[2, 2, -2, -2], [1, 1, -1, -1], [-1, 1, -1, 1], [9, -3, -3, -3], [1, -1, 1, -1], [-1, 1, 1, -1], [1, 1, -1, -1], [0, 0, 0, 0]]);
    const turns = turningPoints(s);
    expect(turns).toHaveLength(3);
    expect(turns.map((t) => t.game)).toEqual([...turns.map((t) => t.game)].sort((a, b) => a - b));
    const solo = turns.find((t) => t.game === 3)!;
    expect(solo).toMatchObject({ without: [1], lead: { player: 0, kept: true }, biggest: true });
    expect(turningText(solo, s, name)).toBe('Du übernimmst die Führung und wirst nicht mehr überholt. Ohne dieses Spiel hätte Anna den Abend gewonnen.');
  });

  it('Gleichstand ohne das Spiel, und wer die Führung wieder verliert', () => {
    const s = session([[3, -1, -1, -1], [-3, 5, -1, -1]]);
    expect(turningPoints(s)).toHaveLength(1);
    const t = turningPoints(s, 1)[0]!;
    expect(t).toMatchObject({ game: 1, without: [0], lead: { player: 1, kept: true } });
    expect(turningText({ ...t, lead: null, without: [0, 2], biggest: false }, s, name)).toBe('Ohne dieses Spiel lägt du und Ben am Ende gleichauf vorn.');
    expect(turningText({ ...t, lead: null, without: null, biggest: false }, s, name)).toBe('8 Punkte Unterschied in einem einzigen Spiel.');
  });

  it('höchstens drei und höchstens jedes zweite Spiel; Gaben ohne Spiel zählen nicht', () => {
    expect(turningPoints(session([[1, 1, -1, -1], [0, 0, 0, 0]]))).toEqual([]);
    expect(turningPoints(session(Array.from({ length: 5 }, () => [1, 1, -1, -1])))).toHaveLength(2);
    expect(turningPoints(evening.session)).toHaveLength(3);
    expect(leaders([1, 3, 3])).toEqual([1, 2]);
  });
});

describe('Titel', () => {
  const none: Facts = { games: 8, tricks: 20, eyes: 400, foxes: 0, foxesLost: 0, karlchen: 0, doppelkoepfe: 0, announced: 1, announcedWon: 0, soloWon: 0, partnered: 8, partneredWon: 1, armutTaken: 0, hochzeiten: 0, streak: 1, low: -3, high: 3, final: 0 };

  it('passt zum Abend: meiste Füchse, meiste Ansagen, bester Partner', () => {
    const t = eveningTitles([{ ...none, foxes: 1 }, { ...none, foxes: 3 }, { ...none, announced: 5, announcedWon: 1 }, { ...none, partneredWon: 6 }]);
    expect(t[1]).toEqual({ id: 'fuchs', name: 'Fuchsschreck', detail: '3 Füchse gefangen' });
    expect(t[2]).toEqual({ id: 'mutig', name: 'Der Mutige', detail: 'In 5 Spielen angesagt, eins davon gewonnen' });
    expect(t[3]).toEqual({ id: 'retter', name: 'Retter', detail: 'Als Partner 6 von 8 Spielen gewonnen' });
    expect(t[0]!.id).not.toBe('fuchs');
  });

  it('niemand geht leer aus, und kein Titel kommt doppelt vor', () => {
    for (const seats of [4, 5, 7])
      for (const seed of [1, 2, 3]) {
        const t = playAll(newTable('Du', 2, seed, { seats }));
        const titles = eveningTitles(eveningFacts(t.session));
        expect(titles).toHaveLength(seats);
        const ids = titles.map((x) => x.id).filter((id) => id !== 'gesellschaft');
        expect(new Set(ids).size).toBe(ids.length);
      }
  });

  it('die gezählten Füchse und Stiche stimmen mit der Abrechnung überein', () => {
    const facts = eveningFacts(evening.session);
    const results = evening.session.games.map((g) => g.report.result);
    const sum = (k: 'foxes' | 'foxesLost' | 'tricks' | 'eyes') => facts.reduce((a, f) => a + f[k], 0);
    const foxes = results.flatMap((r) => r.items).filter((i) => i.key === 'fuchs' || i.key === 'fuchs-am-schwanz').length;
    expect(foxes).toBeGreaterThan(0);
    expect(sum('foxes')).toBe(foxes);
    expect(sum('foxesLost')).toBe(foxes);
    expect(sum('tricks')).toBe(results.reduce((a, r) => a + r.tricks.re + r.tricks.kontra, 0));
    expect(sum('eyes')).toBe(results.reduce((a, r) => a + r.eyes.re + r.eyes.kontra, 0));
  });
});

describe('Ansicht', () => {
  it('Knopf am Rundenende nur nach einem richtigen Abend', () => {
    const final = (t: Table) => renderToStaticMarkup(<Final table={t} onRestart={() => {}} />);
    expect(final(evening)).toContain('Rückblick auf den Abend');
    expect(hasEvening({ ...evening.session, replay: true })).toBe(false);
    expect(final({ ...evening, session: { ...evening.session, games: evening.session.games.slice(0, 1) } })).not.toContain('Rückblick auf den Abend');
  });

  it('ein Tipp auf einen Wendepunkt öffnet das Replay, zurück geht es zum Rückblick', () => {
    const el = document.body.appendChild(document.createElement('div'));
    const root = createRoot(el);
    act(() => root.render(<EveningDialog table={evening} onClose={() => {}} />));
    expect(el.querySelectorAll('.titles li')).toHaveLength(4);
    expect(el.querySelectorAll('.mark-x')).toHaveLength(3);
    act(() => el.querySelectorAll<HTMLButtonElement>('.turns button')[1]!.click());
    expect(el.querySelector('[aria-label="Replay"]')).toBeTruthy();
    act(() => [...el.querySelectorAll('button')].find((b) => b.textContent === 'Zurück zum Rückblick')!.click());
    expect(document.activeElement).toBe(el.querySelectorAll('.turns button')[1]);
    act(() => root.unmount());
  });

  it('Zuschauer sehen alle Namen, niemand heißt „Du“', () => {
    const t = { ...evening, human: -1 as Seat, me: -1, look: 'all' as const, session: { ...evening.session, players: evening.session.players.map((p, i) => (i ? p : { ...p, name: 'Till' })) } };
    const out = renderToStaticMarkup(<EveningDialog table={t} onClose={() => {}} />);
    expect(out).toContain('Till');
    expect(out).not.toMatch(/\bDu\b/);
  });

  it('breites Rundenende: jedes Spiel mit den Punkten aller Spieler, ein Klick öffnet das Replay', () => {
    const el = document.body.appendChild(document.createElement('div'));
    const root = createRoot(el);
    act(() => root.render(<FinalBroad table={evening} actions={null} />));
    const s = evening.session;
    const games = () => [...el.querySelectorAll<HTMLButtonElement>('.all-games thead button')];
    expect(games()).toHaveLength(s.games.length);
    expect(el.querySelectorAll('.all-games thead .turn-no')).toHaveLength(3);
    // Jede Zeile ergibt mit dem Ausgleich den Endstand.
    const num = (x: Element) => Number(x.textContent!.replace(',', '.').replace('–', '0'));
    for (const row of el.querySelectorAll('.all-games tbody tr:not(.kind)')) {
      const cells = [...row.querySelectorAll('td')].map(num);
      expect(cells.slice(0, -1).reduce((a, n) => a + n, 0)).toBeCloseTo(cells.at(-1)!, 1);
    }
    act(() => games()[2]!.click());
    expect(el.querySelector('[aria-label="Replay"]')).toBeTruthy();
    act(() => [...el.querySelectorAll('button')].find((b) => b.textContent === 'Zurück zum Rundenende')!.click());
    expect(document.activeElement).toBe(games()[2]);
    act(() => root.unmount());
  });

  it('breites Rundenende zu fünft: Wer aussetzt, hat einen Strich', () => {
    const t = playAll(newTable('Du', 1, 3, { seats: 5 }));
    const out = renderToStaticMarkup(<FinalBroad table={t} actions={null} />);
    expect(out.match(/title="setzt aus"/g)).toHaveLength(t.session.games.length);
  });
});
