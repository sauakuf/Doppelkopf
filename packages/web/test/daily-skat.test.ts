import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type GameAction, cardId, createRng, randomBotAction } from '@doppelkopf/skat-engine';
import { League } from '../../../server/league';
import { openSqlite } from '../../../server/sqlite-node';
import { daysBefore } from '../src/daily';
import { type DailySkatScore, dailySkatScore, dailySkatTable, dailySkatTie, replayDailySkat } from '../src/games/skat/daily-skat';
import { dailySkatMove } from '../src/games/skat/daily-skat-bot';
import { dailySkatText, skatDailyStore } from '../src/games/skat/SkatDaily';
import { type SkatTable, humanSeat, skatAct } from '../src/games/skat/skat-table';
import { frozenSkatAction } from '../src/games/skat/tagescomputer.js';

const DAY = '2026-12-22';
const NOON = Date.parse(`${DAY}T11:00:00Z`);

/** Spielt zu Ende: die Computer des Tages gegen einen Menschen, der nach `seed` zufällig spielt (`bidRate` 0: passt immer). */
function playOut(day: string, seed = 1, bidRate = 0): SkatTable {
  const rng = createRng(seed);
  let t = dailySkatTable(day);
  while (t.game.phase !== 'finished') t = skatAct(t, dailySkatMove(t) ?? randomBotAction(t.game, rng, { bidRate, kontraRate: 0 })!);
  return t;
}
/** Kurze Prüfsumme der Züge. */
const print = (actions: GameAction[]) => [...JSON.stringify(actions)].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 0x01000193), 0x811c9dc5) >>> 0;

describe('Blatt des Tages für Skat: Karten und Computer', () => {
  it('gleicher Tag, gleiches Spiel; anderer Tag, andere Karten; man sitzt auf allen Plätzen', () => {
    expect(dailySkatTable(DAY)).toEqual(dailySkatTable(DAY));
    const hands = (d: string) => dailySkatTable(d).game.initialHands.map((h) => h.map(cardId));
    expect(hands(DAY)).not.toEqual(hands(daysBefore(DAY, 1)));
    const seats = new Set(Array.from({ length: 30 }, (_, i) => humanSeat(dailySkatTable(daysBefore(DAY, i)))));
    expect([...seats].sort()).toEqual([0, 1, 2]);
  });

  it('gleiche Züge, gleiche Antworten', () => {
    expect(playOut(DAY).game.actions).toEqual(playOut(DAY).game.actions);
  });

  // Schlägt das fehl, spielen Karten oder Computer anders als bei allen, die heute schon gespielt haben: siehe README.
  it('Karten und Computerzüge ändern sich nicht mit der App', () => {
    const run = (day: string) => {
      let t = dailySkatTable(day);
      // Auch auf dem eigenen Platz ein eingefrorener Computer, damit nur das Tagesblatt geprüft wird.
      while (t.game.phase !== 'finished') t = skatAct(t, dailySkatMove(t) ?? frozenSkatAction(t.game, humanSeat(t), t.seed)!);
      return print(t.game.actions);
    };
    expect([0, 1, 2, 3, 4, 5].map((i) => run(daysBefore(DAY, i)))).toEqual([2448890760, 2341939524, 4172001933, 1660054472, 3556089899, 4222708968]);
  });

  it('jeder Tag hat ein Ergebnis, auch wenn alle passen', () => {
    const scores = Array.from({ length: 60 }, (_, i) => dailySkatScore(playOut(daysBefore(DAY, i), i, i % 2))!);
    expect(scores.every((s) => s !== null && Number.isFinite(s.points))).toBe(true);
    expect(new Set(scores.map((s) => s.role))).toEqual(new Set(['allein', 'gegen', 'ramsch']));
    for (const s of scores) if (s.role === 'allein') expect(s.points > 0).toBe(s.won);
  });

  it('Ergebnis in Worten, mit den Farben des gewählten Blatts', () => {
    const s: DailySkatScore = { points: 98, role: 'allein', kind: 'kreuz', hand: true, ouvert: false, won: true, eyes: 74 };
    expect(dailySkatText(s, 'franzoesisch')).toBe('Kreuz Hand allein gewonnen, 74 Augen');
    expect(dailySkatText({ ...s, role: 'gegen', hand: false, won: false }, 'deutsch')).toBe('gegen Eichel verloren, 74 Augen');
    expect(dailySkatText({ ...s, kind: 'null', hand: false }, 'deutsch')).toBe('Null allein gewonnen');
    expect(dailySkatText({ ...s, role: 'ramsch', kind: 'ramsch', won: false }, 'deutsch')).toBe('Ramsch verloren, 74 Augen');
  });
});

describe('Blatt des Tages für Skat: Ergebnisse auf dem Server', () => {
  const done = playOut(DAY);
  const actions = done.game.actions;

  it('eigene Liste, vom Server nachgerechnet; nur das erste Ergebnis zählt', async () => {
    vi.useFakeTimers({ now: NOON });
    const l = new League(openSqlite());
    const a = await l.createAccount('Till');
    const send = (x: unknown) => l.handle('tages-ergebnis', { secret: a.secret, day: DAY, actions: x, game: 'skat' });
    await send(actions);
    await send([]);
    vi.useRealTimers();
    expect(await l.handle('tages-liste', { day: DAY, game: 'skat' })).toEqual({ day: DAY, players: [{ id: a.id, name: 'Till', ...dailySkatScore(done)! }] });
    expect(replayDailySkat(DAY, actions)).toEqual(dailySkatScore(done));
    expect(l.dailyBoard(DAY).players).toEqual([]);
  });

  it('lehnt unfertige, fremde und zu alte Spiele ab', async () => {
    const l = new League(openSqlite());
    const a = await l.createAccount('Till');
    const submit = (day: string, x: unknown) => () => l.submitDaily(a.id, day, x, NOON, 'skat');
    for (const bad of [actions.slice(0, -1), 'quatsch', [null]]) expect(submit(DAY, bad)).toThrow(/passt nicht/);
    expect(submit(daysBefore(DAY, 1), actions)).toThrow(/passt nicht/);
    expect(submit(daysBefore(DAY, 2), actions)).toThrow(/abgeschlossen/);
  });

  it('gleiche Punkte: mehr Augen stehen oben, im Ramsch weniger; Gruppenliste nur für Mitglieder', async () => {
    const s: DailySkatScore = { points: 0, role: 'gegen', kind: 'grand', hand: false, ouvert: false, won: false, eyes: 50 };
    expect(dailySkatTie(s)).toBeGreaterThan(dailySkatTie({ ...s, eyes: 40 }));
    expect(dailySkatTie({ ...s, role: 'ramsch', kind: 'ramsch' })).toBeLessThan(dailySkatTie({ ...s, role: 'ramsch', kind: 'ramsch', eyes: 40 }));
    const l = new League(openSqlite());
    const [till, anna, fremd] = await Promise.all(['Till', 'Anna', 'Fremd'].map((n) => l.createAccount(n)));
    const g = l.createGroup(till!.id, 'Runde');
    l.joinGroup(anna!.id, g.code);
    for (const x of [till!, anna!, fremd!]) l.submitDaily(x.id, DAY, actions, NOON, 'skat');
    const ask = (secret: string) => l.handle('tages-liste', { day: DAY, group: g.id, secret, game: 'skat' });
    expect(((await ask(till!.secret)) as { players: unknown[] }).players).toHaveLength(2);
    await expect(ask(fremd!.secret)).rejects.toThrow(/nicht in dieser Gruppe/);
  });
});

describe('Blatt des Tages für Skat: Speicher auf dem Gerät', () => {
  beforeEach(() => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('angefangenes Spiel geht nur am selben Tag weiter; das Ergebnis geht einmal als Skat an den Server', async () => {
    const start = dailySkatTable(DAY);
    skatDailyStore.save(DAY, start);
    expect(skatDailyStore.load(DAY)).toEqual(start);
    expect(skatDailyStore.load(daysBefore(DAY, -1))).toBeNull();
    skatDailyStore.keep(DAY, start);
    expect(skatDailyStore.result(DAY)).toBeNull();
    const t = playOut(DAY);
    skatDailyStore.keep(DAY, t);
    const fetcher = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ ok: true }));
    vi.stubGlobal('fetch', fetcher);
    const account = { server: 'https://dk.test', id: 'A', name: 'Till', secret: 'GEHEIM' };
    await skatDailyStore.send(account, DAY);
    await skatDailyStore.send(account, DAY);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetcher.mock.calls[0]![1].body))).toMatchObject({ day: DAY, game: 'skat' });
    expect(skatDailyStore.result(DAY)).toMatchObject({ sentTo: 'A', ...dailySkatScore(t)! });
  });
});
