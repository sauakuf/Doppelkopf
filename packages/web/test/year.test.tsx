import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_RULES, type GameState, SEATS, type Seat, applyAction, botAction, extendSession, sessionStats, setStandIn } from '@doppelkopf/engine';
import { YearView } from '../src/components/YearView';
import { legacyToArchived, parseLegacy } from '../src/legacy-report';
import { archiveEntry, archiveRound } from '../src/persist';
import { advance, newOnlineTable, newTable, playOn, quitAlone } from '../src/useTable';
import { type YearGame, type YearRound, allRounds, archivedToYear, loadYearRounds, logSession, mergeRounds, putYearRounds, sessionToYear } from '../src/year';
import { announcementRows, byRound, entriesOf, highlights, median, pairings, playersOf, soloKinds, summarize, yearsOf } from '../src/year-stats';

const sample = readFileSync(new URL('./fixtures/legacy-spielbericht.txt', import.meta.url), 'utf8');

beforeEach(() => {
  const data = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
});
afterEach(() => {
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

type T = ReturnType<typeof newTable>;
function finishGame(t: T): T {
  let g: GameState = t.game;
  while (g.phase !== 'finished') g = applyAction(g, SEATS.map((x) => botAction(g, x as Seat, 'leicht')).find(Boolean)!);
  return { ...t, game: g };
}
function play(t: T, games: number, after: (t: T, i: number) => void = () => {}): T {
  for (let i = 0; i < games && !t.session.finished; i++) {
    t = advance(finishGame(t), 40 + i);
    after(t, i);
  }
  return t;
}
const at = (s: string) => new Date(s);

describe('Aufzeichnung für den Jahresrückblick', () => {
  it('hält jede Partie einmal fest, mit Punkten, Siegen und Ansagen wie in der Statistik', () => {
    const t = play(newTable('Du', 4, 3), 30, (x, i) => logSession(x.session, 0, false, new Date(Date.UTC(2026, 11, 20, 12, i))));
    const [r, ...rest] = loadYearRounds();
    expect(rest).toEqual([]);
    expect(r!.games).toHaveLength(t.session.games.length);
    expect(r!.games[2]!.s).toBe(120);
    const es = entriesOf([r!], 2026);
    sessionStats(t.session).forEach((p, i) => {
      const mine = es.filter((e) => e.player === i);
      const sum = Object.values(p.modes).reduce((a, m) => ({ games: a.games + m.games, wins: a.wins + m.wins, points: a.points + m.points, announced: a.announced + m.announced }), { games: 0, wins: 0, points: 0, announced: 0 });
      const s = summarize(mine);
      expect({ games: s.n, wins: s.won, points: s.sum, announced: mine.filter((e) => e.ann != null).length }).toEqual(sum);
    });
    // Je Runde höchstens so viele Spiele wie Teilnehmer.
    for (let n = 1; n <= r!.rounds; n++) expect(r!.games.filter((g) => g.k !== 'kein' && g.r === n).length).toBeLessThanOrEqual(4);
  });

  it('nach dem Neuladen: Unbekanntes bleibt draußen, Bekanntes wird nachgetragen', () => {
    let t = play(newTable('Du', 4, 3), 2);
    logSession(t.session, 0, true);
    expect(loadYearRounds()).toEqual([]);
    logSession(t.session, 0);
    t = play(t, 1);
    logSession(t.session, 0, true);
    expect(loadYearRounds()[0]!.games).toHaveLength(3);
    logSession(t.session, -1);
    expect(loadYearRounds()).toHaveLength(1);
  });

  it('Partie steht auch im Archiv, auch nach „Doch weiterspielen“: zählt nur einmal', () => {
    let t = quitAlone(finishGame(play(newTable('Du', 4, 23), 5)), 'sofort');
    archiveRound(t.session);
    // Der erste Teil lief noch ohne Aufzeichnung.
    t = play(playOn(t, 1, 5), 40);
    logSession(t.session, 0);
    archiveRound(t.session);
    expect(allRounds()).toHaveLength(1);
    expect(allRounds()[0]!.done).toBe(true);
    expect(extendSession(t.session, 1).finished).toBe(false);
  });

  it('vertretene Spiele zählen für den Vertretenen nicht, er bleibt ein Mensch', () => {
    let t = play(newOnlineTable(['Till', 'Anna'], 4, 11), 2);
    const before = sessionToYear(t.session, 0, null, at('2026-12-20T12:00:00Z'));
    t = { ...t, session: setStandIn(t.session, 1, true) };
    t = play(t, 1);
    const r = sessionToYear(t.session, 0, before, at('2026-12-20T12:10:00Z'));
    expect(r.bots.slice(0, 2)).toEqual([null, null]);
    const last = r.games.at(-1)!;
    if (last.k !== 'kein') {
      expect(last.bot).toEqual([1]);
      expect(entriesOf([r], 2026).filter((e) => e.game === last && e.key === 'Anna')).toEqual([]);
    }
    expect(r.games[0]!.bot).toBeUndefined();
  });
});

describe('Ältere Partien', () => {
  it('Archiv: Solospieler, Partner, Runde und Sieger stimmen mit der echten Partie überein', () => {
    let soli = 0;
    for (let seed = 0; seed < 12; seed++) {
      const s = play(newTable('Du', 4, seed, { rules: { ...DEFAULT_RULES, pflichtsoloMode: 'vorfuehrung' } }), 30).session;
      const real = sessionToYear(s, 0, null);
      const old = archivedToYear(archiveEntry(s));
      real.games.forEach((g, i) => {
        const o = old.games[i]!;
        expect(o.k).toBe(g.k);
        expect(o.r).toBe(g.r);
        if (g.k === 'kein' || g.pts.some((x) => x === 0)) return;
        expect(o.pts).toEqual(g.pts);
        expect([o.by, o.solo, o.pflicht]).toEqual([g.by, g.solo, g.pflicht]);
        const same = (x: YearGame) => x.pts.map((_, p) => x.re!.includes(p) === x.re!.includes(0));
        expect(same(o)).toEqual(same(g));
        if (g.win) expect(o.re!.includes(0) === (o.win === 're')).toBe(g.re!.includes(0) === (g.win === 're'));
        if (g.k === 'solo') soli++;
      });
    }
    expect(soli).toBeGreaterThan(0);
  });

  it('Spielbericht: Namen, Soli und Pflichtsolo erschlossen, Ansagen unbekannt', () => {
    const r = archivedToYear(legacyToArchived(parseLegacy(sample), 1, new Date(2026, 4, 12, 21), true));
    const es = entriesOf([r], 2026, 'freunde');
    expect(playersOf(es).map((p) => p.key)).toEqual(['Du', 'Gollum', 'Obernudel', 'Toaster']);
    expect(es.filter((e) => e.solo).map((e) => [e.key, e.game.solo, e.game.pflicht, e.points, e.won, e.game.r])).toEqual([
      ['Du', 'rein-pik', true, 6, true, 1],
      ['Toaster', 'buben', true, 9, true, 3],
      ['Obernudel', 'rein-pik', true, -6, false, 3],
      ['Gollum', 'buben', true, -6, false, 3],
      ['Obernudel', 'fleischlos', false, -12, false, 4],
    ]);
    expect(es.every((e) => e.ann === undefined)).toBe(true);
    expect(entriesOf([r], 2026, 'computer')).toEqual([]);
  });

  it('derselbe Bericht im Archiv und im Rückblick zählt einmal; kaputter Speicher stört nicht', () => {
    const a = legacyToArchived(parseLegacy(sample), 1, new Date(2026, 4, 12, 21));
    expect(putYearRounds([archivedToYear(a)])).toBe(true);
    expect(mergeRounds(loadYearRounds(), [a])).toHaveLength(1);
    localStorage.setItem('doppelkopf.year.v1', '{"x":1}');
    expect(loadYearRounds()).toEqual([]);
  });
});

/** Kleine Partie von Hand: Du, Anna, Ben und ein Computer. */
const round = (games: Partial<YearGame>[], over: Partial<YearRound> = {}): YearRound => ({
  id: 'x', t: '2026-06-01T12:00:00Z', names: ['Till', 'Anna', 'Ben', 'Igel'], me: 0, bots: [null, null, null, 'schwer'], rounds: 4, done: true, totals: [5, 1, -3, -3],
  games: games.map((g, i) => ({ s: i * 60, r: 1, k: 'normal', pts: [1, 1, -1, -1], re: [0, 1], win: 're', ...g })),
  ...over,
});
const solo = (r: number, by: number, won: boolean, kind: YearGame['solo'] = 'damen', pflicht = false): Partial<YearGame> => ({ r, k: 'solo', solo: kind, by, pflicht, re: [by], win: won ? 're' : 'kontra', pts: [0, 1, 2, 3].map((p) => (p === by ? 3 : -1) * (won ? 2 : -2)) });

describe('Auswertung', () => {
  it('Median, Durchschnitt und Siegquote', () => {
    expect([median([]), median([3, 1, 2]), median([4, 1, 2, 3])]).toEqual([0, 2, 2.5]);
    expect(summarize([{ points: 6, won: true }, { points: -2, won: false }, { points: 2, won: null }])).toEqual({ n: 3, won: 1, decided: 2, sum: 6, avg: 2, median: 2 });
  });

  it('Soli nach Art und Runde, von vorn und vom Ende', () => {
    const r = round([solo(1, 0, true, 'damen', true), solo(2, 0, true), solo(4, 0, false, 'buben'), solo(3, 1, true), {}]);
    const mine = entriesOf([r], 2026).filter((e) => e.key === 'Du');
    const soli = mine.filter((e) => e.solo);
    expect(soloKinds(soli).map((k) => [k.kind, k.s.n, k.s.won])).toEqual([['damen', 2, 2], ['buben', 1, 0]]);
    expect(byRound(mine, (e) => e.solo, 'vorn').map((x) => [x.round, x.s.n, x.s.won, x.s.avg])).toEqual([[1, 1, 1, 6], [2, 1, 1, 6], [3, 0, 0, 0], [4, 1, 0, -6]]);
    expect(byRound(mine, (e) => e.solo, 'hinten')[0]).toMatchObject({ round: 1, s: { n: 1, won: 0 } });
    const open = entriesOf([{ ...r, done: undefined }], 2026).filter((e) => e.key === 'Du');
    expect(byRound(open, (e) => e.solo, 'hinten')).toEqual([]);
  });

  it('Paarungen: nur dieselbe Partei, Gegner eines Solos auf Wunsch', () => {
    const r = round([{}, { pts: [-2, 2, 2, -2], re: [0, 3], win: 'kontra' }, solo(2, 0, true)]);
    const es = entriesOf([r], 2026);
    expect(pairings(es).map((p) => [p.a, p.b, p.s.n, p.s.won, p.s.avg])).toEqual([
      ['Anna', 'Ben', 1, 1, 2],
      ['Du', 'Anna', 1, 1, 1],
      ['Ben', 'Computer (schwer)', 1, 0, -1],
      ['Du', 'Computer (schwer)', 1, 0, -2],
    ]);
    expect(pairings(es, true).find((p) => p.a === 'Anna' && p.b === 'Ben')!.s).toMatchObject({ n: 2, sum: 0 });
  });

  it('Ansagen je Stufe, Höhepunkte und Jahre', () => {
    const r = round([{ ann: [[0, 0]] }, { ann: [[2, 0], [0, 1]], win: 'kontra', pts: [-3, -3, 3, 3] }, {}, {}]);
    const es = entriesOf([r], 2026);
    const of = (k: string) => es.filter((e) => e.key === k);
    expect(announcementRows(of('Du')).map((x) => [x.level, x.s.n, x.s.won])).toEqual([['re', 1, 1], [1, 1, 0]]);
    expect(announcementRows(of('Ben')).map((x) => x.level)).toEqual(['kontra']);
    expect(highlights(of('Du'))).toMatchObject({ rounds: 1, finished: 1, first: 1, streak: 2, best: { points: 1 }, worst: { points: -3 }, bestRound: { points: 5 }, busiestDay: { games: 4 } });
    expect(yearsOf([r, round([{}], { t: '2024-03-01T12:00:00Z' })])).toEqual([2026, 2024]);
    expect(entriesOf([r], 2025)).toEqual([]);
  });

  it('Seite: leer und mit Zahlen', () => {
    expect(renderToStaticMarkup(<YearView rounds={[]} />)).toContain('Noch keine Spiele');
    const html = renderToStaticMarkup(<YearView rounds={[round([solo(1, 0, true, 'damen', true), solo(2, 0, false, 'damen'), {}])]} />);
    for (const t of ['Pflichtsolo', 'Lustsolo', 'Damensolo', 'Du und Anna', '2 (100 %)']) expect(html).toContain(t);
  });
});
