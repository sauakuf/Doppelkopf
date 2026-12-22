import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type GameAction, type GameState, type Seat, SEATS, applyAction, botAction, cardId, createRng, legalReservations, simpleBotAction } from '@doppelkopf/engine';
import { League } from '../../../server/league';
import { openSqlite } from '../../../server/sqlite-node';
import { dailyDay, dailyRanks, dailyScore, dailySeed, dailyTable, daysBefore, replayDaily } from '../src/daily';
import { doppelkopfDailyStore } from '../src/daily-store';
import { type Table, actorOf } from '../src/table-logic';

const { result: dailyResult, keep: keepDailyResult, load: loadDaily, save: saveDaily, send: sendDailyResults } = doppelkopfDailyStore;
const DAY = '2026-12-22';
const NOON = Date.parse(`${DAY}T11:00:00Z`);

/** Spielt schnell zu Ende (einfache Computer auf allen Plätzen). */
function playOut(t: Table): Table {
  let g = t.game;
  while (g.phase !== 'finished') g = applyAction(g, simpleBotAction(g, actorOf(g) as Seat)!);
  return { ...t, game: g };
}

describe('Blatt des Tages: Karten', () => {
  it('gleicher Tag, gleiches Spiel; anderer Tag, andere Karten', () => {
    expect(dailyTable(DAY)).toEqual(dailyTable(DAY));
    const hands = (d: string) => dailyTable(d).game.initialHands.map((h) => h.map(cardId));
    expect(hands(DAY)).not.toEqual(hands(daysBefore(DAY, 1)));
  });

  it('ein ganzes Jahr lang kann kein Spiel ausfallen, und man sitzt auf allen Plätzen', () => {
    const seats = new Set<number>();
    for (let i = 0; i < 365; i++) {
      const t = dailyTable(daysBefore(DAY, i));
      seats.add(t.human);
      for (const s of SEATS) expect(legalReservations({ ...t.game, turn: s }, s).filter((r) => r.type === 'armut' || r.type === 'schmeissen')).toEqual([]);
    }
    expect([...seats].sort()).toEqual([0, 1, 2, 3]);
  });

  it('der Tag wechselt um Mitternacht deutscher Zeit, im Winter wie im Sommer', () => {
    expect(dailyDay(new Date('2026-12-22T22:59:00Z'))).toBe('2026-12-22');
    expect(dailyDay(new Date('2026-12-22T23:00:00Z'))).toBe('2026-12-23');
    expect(dailyDay(new Date('2026-07-01T22:00:00Z'))).toBe('2026-07-02');
    expect(daysBefore('2027-01-01', 1)).toBe('2026-12-31');
  });

  it('gleiche Züge, gleiche Antworten: die Computer spielen mit festem Zufall', () => {
    const run = () => {
      const t = dailyTable(DAY);
      let g: GameState = t.game;
      while (g.phase !== 'finished') {
        const seat = actorOf(g) as Seat;
        const a: GameAction = seat === t.human ? simpleBotAction(g, seat)! : botAction(g, seat, 'schwer', createRng(dailySeed(DAY) + g.actions.length * 7919))!;
        g = applyAction(g, a);
      }
      return g.actions;
    };
    expect(run()).toEqual(run());
  }, 60_000);

  it('gleiche Punkte teilen sich den Platz', () => {
    expect(dailyRanks([{ points: 4 }, { points: 2 }, { points: 2 }, { points: -1 }])).toEqual([1, 2, 2, 4]);
  });
});

describe('Blatt des Tages: Ergebnisse auf dem Server', () => {
  const done = playOut(dailyTable(DAY));
  const actions = done.game.actions;

  it('rechnet das Spiel selbst nach; nur das erste Ergebnis zählt', async () => {
    const l = new League(openSqlite());
    const a = await l.createAccount('Till');
    l.submitDaily(a.id, DAY, actions, NOON);
    l.submitDaily(a.id, DAY, [], NOON);
    expect(l.dailyBoard(DAY).players).toEqual([{ id: a.id, name: 'Till', ...dailyScore(done)! }]);
    expect(replayDaily(DAY, actions)).toEqual(dailyScore(done));
    expect(l.dailyBoard(daysBefore(DAY, 1)).players).toEqual([]);
  });

  it('lehnt unfertige, fremde und zu alte Spiele ab', async () => {
    const l = new League(openSqlite());
    const a = await l.createAccount('Till');
    expect(() => l.submitDaily(a.id, DAY, actions.slice(0, -1), NOON)).toThrow(/passt nicht/);
    expect(() => l.submitDaily(a.id, DAY, 'quatsch', NOON)).toThrow(/passt nicht/);
    expect(() => l.submitDaily(a.id, DAY, [null], NOON)).toThrow(/passt nicht/);
    expect(() => l.submitDaily(a.id, daysBefore(DAY, 1), actions, NOON)).toThrow(/passt nicht/);
    expect(() => l.submitDaily(a.id, daysBefore(DAY, 2), actions, NOON)).toThrow(/abgeschlossen/);
    expect(() => l.submitDaily(a.id, daysBefore(DAY, -1), actions, NOON)).toThrow(/abgeschlossen/);
    // Am nächsten Tag geht es noch (spät oder ohne Internet gespielt).
    l.submitDaily(a.id, DAY, actions, NOON + 86_400_000);
    expect(l.dailyBoard(DAY).players).toHaveLength(1);
  });

  it('Gruppenliste zeigt nur Mitglieder und nur ihnen', async () => {
    const l = new League(openSqlite());
    const [till, anna, fremd] = await Promise.all(['Till', 'Anna', 'Fremd'].map((n) => l.createAccount(n)));
    const g = l.createGroup(till!.id, 'Runde');
    l.joinGroup(anna!.id, g.code);
    for (const a of [till!, anna!, fremd!]) l.submitDaily(a.id, DAY, actions, NOON);
    const ask = (secret: string) => l.handle('tages-liste', { day: DAY, group: g.id, secret });
    expect(((await ask(till!.secret)) as { players: unknown[] }).players).toHaveLength(2);
    await expect(ask(fremd!.secret)).rejects.toThrow(/nicht in dieser Gruppe/);
    expect(((await l.handle('tages-liste', { day: DAY })) as { players: unknown[] }).players).toHaveLength(3);
  });
});

describe('Blatt des Tages: Speicher auf dem Gerät', () => {
  beforeEach(() => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());
  const account = { server: 'https://dk.test', id: 'A', name: 'Till', secret: 'GEHEIM' };

  it('angefangenes Spiel geht weiter, aber nur am selben Tag', () => {
    const t = dailyTable(DAY);
    const g = applyAction(t.game, simpleBotAction(t.game, actorOf(t.game) as Seat)!);
    saveDaily(DAY, { ...t, game: g });
    expect(loadDaily(DAY)?.game).toEqual(g);
    expect(loadDaily(daysBefore(DAY, -1))).toBeNull();
  });

  it('sendet jedes Ergebnis genau einmal und behält es bei einem Fehler', async () => {
    keepDailyResult(DAY, dailyTable(DAY));
    expect(dailyResult(DAY)).toBeNull();
    const t = playOut(dailyTable(DAY));
    keepDailyResult(DAY, t);
    const fetcher = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ error: 'kaputt' }, { status: 500 }));
    vi.stubGlobal('fetch', fetcher);
    await expect(sendDailyResults(account, DAY)).rejects.toThrow('kaputt');
    expect(dailyResult(DAY)?.actions).toEqual(t.game.actions);
    fetcher.mockImplementation(async () => Response.json({ ok: true }));
    await sendDailyResults(account, DAY);
    await sendDailyResults({ ...account, id: 'B' }, DAY);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(dailyResult(DAY)).toMatchObject({ sentTo: 'A', ...dailyScore(t)! });
  });
});
