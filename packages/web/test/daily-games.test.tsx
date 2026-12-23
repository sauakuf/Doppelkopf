import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRng } from '@doppelkopf/core';
import { cardId } from '@doppelkopf/skat-engine';
import { legalPlays as skLegal } from '@doppelkopf/schafkopf-engine';
import { cardId as stCardId, legalBids, legalPlays as stLegal } from '@doppelkopf/stiche-engine';
import { League } from '../../../server/league';
import { openSqlite } from '../../../server/sqlite-node';
import { OpenDaily } from '../src/components/DailyButton';
import { DailyNav } from '../src/components/DailyNav';
import { daysBefore } from '../src/daily';
import { dailyStates, nextDaily } from '../src/daily-store';
import { type DailySchafkopfScore, dailySchafkopfScore, dailySchafkopfTable, dailySchafkopfTie, replayDailySchafkopf } from '../src/games/schafkopf/daily-schafkopf';
import { dailySchafkopfMove } from '../src/games/schafkopf/daily-schafkopf-bot';
import { dailySchafkopfText, schafkopfDailyStore } from '../src/games/schafkopf/SchafkopfDaily';
import { type SchafkopfTable, act } from '../src/games/schafkopf/table';
import { frozenSchafkopfAction } from '../src/games/schafkopf/tagescomputer.js';
import { dailyStScore, dailyStTable, dailyStText, dailyStTie, replayDailySt } from '../src/games/stiche/daily-stiche';
import { dailyStMove } from '../src/games/stiche/daily-stiche-bot';
import { stDailyStore } from '../src/games/stiche/StDaily';
import { type StTable, stAct } from '../src/games/stiche/st-table';
import { frozenStAction } from '../src/games/stiche/tagescomputer.js';

const DAY = '2026-12-22';
const NOON = Date.parse(`${DAY}T11:00:00Z`);
const days = (n: number) => Array.from({ length: n }, (_, i) => daysBefore(DAY, i));

/** Die Computer des Tages gegen einen Menschen, der immer passt und zufällig legt. */
function playSchafkopf(day: string, seed = 1): SchafkopfTable {
  const rng = createRng(seed);
  let t = dailySchafkopfTable(day);
  while (t.game.phase !== 'finished') {
    const legal = skLegal(t.game);
    t = act(t, dailySchafkopfMove(t) ?? (t.game.phase === 'bidding' ? { type: 'pass', seat: 0 } : { type: 'play', seat: 0, card: cardId(legal[Math.floor(rng() * legal.length)]!) }));
  }
  return t;
}
/** Ebenso; der Mensch sagt die kleinste erlaubte Zahl an. */
function playStiche(day: string, seed = 1): StTable {
  const rng = createRng(seed);
  let t = dailyStTable(day);
  while (t.game.phase !== 'finished') {
    const legal = stLegal(t.game);
    t = stAct(t, dailyStMove(t) ?? (t.game.phase === 'bidding' ? { type: 'bid', seat: 0, tricks: legalBids(t.game)[0]! } : { type: 'play', seat: 0, card: stCardId(legal[Math.floor(rng() * legal.length)]!) }));
  }
  return t;
}
/** Kurze Prüfsumme der Züge. */
const print = (actions: unknown[]) => [...JSON.stringify(actions)].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 0x01000193), 0x811c9dc5) >>> 0;

describe('Blatt des Tages für Schafkopf und Stiche ansagen: Karten und Computer', () => {
  it('gleicher Tag, gleiches Spiel; anderer Tag, andere Karten; der Geber wechselt', () => {
    for (const table of [dailySchafkopfTable, dailyStTable]) {
      expect(table(DAY)).toEqual(table(DAY));
      expect(table(DAY).game.hands).not.toEqual(table(daysBefore(DAY, 1)).game.hands);
    }
    expect(new Set(days(30).map((d) => dailySchafkopfTable(d).session.dealer)).size).toBe(4);
    expect(new Set(days(30).map((d) => dailyStTable(d).game.dealer)).size).toBe(4);
  });

  // Schlägt das fehl, spielen Karten oder Computer anders als bei allen, die heute schon gespielt haben: siehe README.
  it('Karten und Computerzüge ändern sich nicht mit der App', () => {
    const schafkopf = (day: string) => {
      let t = dailySchafkopfTable(day);
      while (t.game.phase !== 'finished') t = act(t, dailySchafkopfMove(t) ?? frozenSchafkopfAction(t.game, 0, t.seed)!);
      return print(t.game.actions);
    };
    const stiche = (day: string) => {
      let t = dailyStTable(day);
      while (t.game.phase !== 'finished') t = stAct(t, dailyStMove(t) ?? frozenStAction(t.game, 0, t.seed)!);
      return print(t.game.actions);
    };
    expect(days(4).map(schafkopf)).toEqual([3894432145, 514825117, 1054371708, 1142270524]);
    expect(days(4).map(stiche)).toEqual([355510800, 358441341, 283077358, 4188783631]);
  });

  it('jeder Tag hat ein Ergebnis, auch wenn alle passen', () => {
    const scores = days(60).map((d, i) => dailySchafkopfScore(playSchafkopf(d, i))!);
    expect(scores.every((s) => s && s.points !== 0 && s.points > 0 === s.won)).toBe(true);
    expect(new Set(scores.map((s) => s.role))).toEqual(new Set(['partner', 'gegen', 'ramsch']));
    for (const d of days(5)) {
      const s = dailyStScore(playStiche(d))!;
      expect(s.points).toBe(s.bid === s.won ? 10 + s.won : -2 * Math.abs(s.bid - s.won));
    }
  });

  it('Ergebnis in Worten und Reihenfolge bei gleichen Punkten', () => {
    const s: DailySchafkopfScore = { points: 20, role: 'partner', contract: { type: 'ruf', suit: 'karo' }, won: true, eyes: 74 };
    expect(dailySchafkopfText(s, 'franzoesisch')).toBe('Rufspiel auf Karo Ass als Partner gewonnen, 74 Augen');
    expect(dailySchafkopfText({ ...s, role: 'gegen', contract: { type: 'wenz' }, won: false }, 'deutsch')).toBe('gegen Wenz verloren, 74 Augen');
    expect(dailySchafkopfText({ ...s, role: 'ramsch', contract: null }, 'deutsch')).toBe('Ramsch überstanden, 74 Augen');
    expect(dailySchafkopfTie(s)).toBeGreaterThan(dailySchafkopfTie({ ...s, eyes: 61 }));
    expect(dailySchafkopfTie({ ...s, role: 'ramsch' })).toBeLessThan(dailySchafkopfTie({ ...s, role: 'ramsch', eyes: 20 }));
    expect(dailyStText({ points: 11, bid: 1, won: 1, others: 0 })).toBe('1 Stich angesagt und getroffen');
    expect(dailyStText({ points: -4, bid: 1, won: 3, others: 0 })).toBe('1 angesagt, 3 gemacht');
    expect(dailyStTie({ points: 11, bid: 1, won: 1, others: 5 })).toBeGreaterThan(dailyStTie({ points: 11, bid: 1, won: 1, others: 20 }));
  });
});

describe('Blatt des Tages für Schafkopf und Stiche ansagen: Ergebnisse auf dem Server', () => {
  const sk = playSchafkopf(DAY).game;
  const st = playStiche(DAY).game;

  it('je Spiel eine eigene Liste, vom Server nachgerechnet; Unpassendes lehnt er ab', async () => {
    const l = new League(openSqlite());
    const a = await l.createAccount('Till');
    const list = async (game?: string) => ((await l.handle('tages-liste', { day: DAY, game })) as { players: unknown[] }).players;
    const submit = (game: string, x: unknown) => () => l.submitDaily(a.id, DAY, x, NOON, game);
    for (const [game, actions] of [['schafkopf', sk.actions], ['stiche', st.actions]] as const) {
      for (const bad of [actions.slice(0, -1), 'quatsch', [null], []]) expect(submit(game, bad)).toThrow(/passt nicht/);
      submit(game, actions)();
    }
    expect(submit('stiche', sk.actions)()).toEqual({ ok: true }); // Das erste Ergebnis bleibt.
    expect(await list('schafkopf')).toEqual([{ id: a.id, name: 'Till', ...dailySchafkopfScore({ game: sk })! }]);
    expect(await list('stiche')).toEqual([{ id: a.id, name: 'Till', ...dailyStScore({ game: st })! }]);
    expect([await list(), await list('doppelkopf'), await list('skat')]).toEqual([[], [], []]);
    await expect(list('maumau')).rejects.toThrow(/kein Blatt des Tages/);
    expect(replayDailySchafkopf(DAY, sk.actions)).toEqual(dailySchafkopfScore({ game: sk }));
    expect(replayDailySt(DAY, st.actions)).toEqual(dailyStScore({ game: st }));
  });
});

describe('Blätter des Tages verbunden', () => {
  beforeEach(() => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  const done = (game: string, points = 4) => localStorage.setItem(`${game}.daily.results.v1`, JSON.stringify([{ day: DAY, points }]));
  const nav = (game: 'doppelkopf' | 'stiche') =>
    renderToStaticMarkup(
      <OpenDaily.Provider value={() => undefined}>
        <DailyNav game={game} day={DAY} />
      </OpenDaily.Provider>,
    );

  it('schlägt reihum das nächste offene Spiel vor, aber erst nach dem eigenen', () => {
    const next = (game: Parameters<typeof nextDaily>[0]) => nextDaily(game, dailyStates(DAY))?.id;
    expect(nav('doppelkopf')).not.toContain('Weiter mit');
    done('doppelkopf');
    expect(nav('doppelkopf')).toContain('Weiter mit Skat');
    expect(nav('doppelkopf')).toContain('✓ +4');
    done('skat');
    expect(next('doppelkopf')).toBe('schafkopf');
    done('stiche');
    expect(nav('stiche')).toContain('Weiter mit Schafkopf');
    done('schafkopf');
    expect(next('stiche')).toBeUndefined();
    expect(nav('stiche')).toContain('alle 4 Blätter gespielt');
  });

  it('gestern gespielte Blätter zählen heute nicht; angefangene sind als solche zu sehen', () => {
    done('doppelkopf');
    expect(dailyStates(daysBefore(DAY, -1)).every((s) => s.points === null && !s.begun)).toBe(true);
    stDailyStore.save(DAY, dailyStTable(DAY));
    expect(dailyStates(DAY).find((s) => s.id === 'stiche')).toMatchObject({ points: null, begun: true });
  });

  it('merkt sich angefangene Spiele und Ergebnisse je Spiel', () => {
    const start = dailySchafkopfTable(DAY);
    schafkopfDailyStore.save(DAY, start);
    expect(schafkopfDailyStore.load(DAY)).toEqual(start);
    expect(schafkopfDailyStore.load(daysBefore(DAY, -1))).toBeNull();
    const t = playSchafkopf(DAY);
    schafkopfDailyStore.keep(DAY, t);
    expect(schafkopfDailyStore.result(DAY)).toMatchObject(dailySchafkopfScore(t)!);
    expect(stDailyStore.result(DAY)).toBeNull();
  });
});
