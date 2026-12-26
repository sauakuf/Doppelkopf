import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { League } from '../../../server/league';
import { openSqlite } from '../../../server/sqlite-node';
import { DayView } from '../src/components/StammtischDay';
import type { TableGame } from '../src/net/protocol';
import { type DayRound, clockLabel, dayLabel, dayOf, gamesText, groupDays, reviewDay } from '../src/stammtisch-day';

/** Runde aus „Name: Punkte“; „PC…“ sind Computer, „*“ am Ende Gäste. */
function round(t: string, game: TableGame, points: Record<string, number>, deals = 16): DayRound {
  const best = Math.max(...Object.values(points));
  return { t, game, deals, players: Object.entries(points).map(([n, p]) => ({ id: n, name: n.replace('*', ''), guest: n.endsWith('*'), computer: n.startsWith('PC'), points: p, won: p === best })) };
}

describe('Tage', () => {
  it('zählt die Nacht bis 5 Uhr deutscher Zeit zum Vortag, im Sommer wie im Winter', () => {
    expect(dayOf('2026-12-23T22:59:00Z')).toBe('2026-12-23');
    expect(dayOf('2026-12-24T03:59:00Z')).toBe('2026-12-23'); // 4:59 Uhr
    expect(dayOf('2026-12-24T04:00:00Z')).toBe('2026-12-24'); // 5:00 Uhr
    expect(dayOf('2026-07-02T02:59:00Z')).toBe('2026-07-01'); // Sommerzeit, 4:59 Uhr
    expect(dayOf('2027-01-01T00:30:00Z')).toBe('2026-12-31');
    expect(dayLabel('2026-12-23')).toBe('Mittwoch, 23.12.26');
    expect(clockLabel('2026-12-23T23:55:00Z')).toBe('00:55');
  });

  it('fasst Nachmittag, Abend und Nacht zusammen, der jüngste Tag zuerst', () => {
    const p = { Till: 1, Anna: -1 };
    const at = ['2026-12-22T20:00:00Z', '2026-12-23T14:00:00Z', '2026-12-23T21:00:00Z', '2026-12-24T01:30:00Z', '2026-12-24T04:20:00Z', '2026-12-24T18:00:00Z'];
    const days = groupDays([...at].reverse().map((t) => round(t, 'skat', p)));
    expect(days.map((d) => [d.day, d.rounds.map((r) => r.t)])).toEqual([
      ['2026-12-24', [at[5]]],
      // 5:20 Uhr, aber keine drei Stunden nach der vorigen Runde: Der Abend geht weiter.
      ['2026-12-23', at.slice(1, 5)],
      ['2026-12-22', [at[0]]],
    ]);
    expect(groupDays([])).toEqual([]);
  });
});

const evening = [
  round('2026-12-23T19:00:00Z', 'doppelkopf', { Till: 12, Anna: 3, Ben: -5, 'PC Fuchs': -10 }),
  round('2026-12-23T20:30:00Z', 'skat', { Till: -80, Anna: 200, Ben: 40 }, 12),
  round('2026-12-23T21:30:00Z', 'doppelkopf', { Anna: 6, Ben: 6, 'Cleo*': -4, 'PC Hase': 8 }),
  round('2026-12-24T00:10:00Z', 'schwimmen', { Anna: 1, Ben: 0, 'Cleo*': 0 }, 1),
];

describe('Auswertung', () => {
  const r = reviewDay(evening);
  const of = (n: string) => r.players.find((p) => p.name === n)!;

  it('nennt alle Menschen, die mitgespielt haben, und zählt Tagespunkte über alle Spiele', () => {
    expect(r.players.map((p) => [p.name, p.points, p.rounds, p.wins])).toEqual([
      ['Anna', 6.5, 4, 2],
      ['Ben', 3, 4, 0],
      ['Till', 2, 2, 1],
      ['Cleo', 0.5, 2, 0],
    ]);
    expect(of('Cleo').guest).toBe(true);
    expect(gamesText(evening)).toBe('2× Doppelkopf, Skat, Schwimmen');
  });

  it('Verlauf: endet beim Tagesstand, wer fehlt bleibt stehen, und die Führung wechselt einmal', () => {
    r.lines.forEach((l, i) => expect(l.at(-1)!.y).toBe(r.players[i]!.points));
    expect(r.lines[2]!.map((p) => p.y)).toEqual([0, 2, 2, 2, 2]);
    expect(r.lines[2]![4]!.note).toBe('nicht dabei');
    expect(r.lead).toEqual([2, 0, null, null]);
  });

  it('gibt jedem einen eigenen Titel, der stimmt', () => {
    expect(of('Anna').title).toEqual({ name: 'Tagessieger', detail: '6,5 Tagespunkte, mehr als alle anderen' });
    expect(of('Cleo').title).toEqual({ name: 'Nachtschwärmer', detail: 'Erst ab Partie 3 dabei' });
    expect(of('Till').title).toEqual({ name: 'Früh im Bett', detail: 'Nach Partie 2 war Schluss' });
    expect(new Set(r.players.map((p) => p.title.name)).size).toBe(4);
  });

  it('kommt mit Gleichstand und mit nur einem Menschen zurecht', () => {
    const tie = reviewDay([round('2026-12-23T19:00:00Z', 'skat', { Till: 5, Anna: 5 })]);
    expect(tie.players.map((p) => p.points)).toEqual([0.5, 0.5]);
    expect(tie.players.map((p) => p.title.name)).not.toContain('Tagessieger');
    expect(tie.lead).toEqual([null]);
    const alone = reviewDay([round('2026-12-23T19:00:00Z', 'doppelkopf', { Till: 5, 'PC 1': 1 })]);
    expect(alone.players).toMatchObject([{ name: 'Till', points: 0, title: { name: 'Siegertyp' } }]);
  });
});

describe('Ansicht', () => {
  it('zeigt Teilnehmer, Verlauf und Runden; Computer nur in den Runden', () => {
    const html = renderToStaticMarkup(<DayView days={groupDays(evening)} me="Anna" />);
    expect(html).toContain('4 Partien: 2× Doppelkopf, Skat, Schwimmen. 4 Personen haben mitgespielt.');
    expect(html).toContain('Du übernimmst die Führung in der Tageswertung.');
    expect(html).toContain('<b>gewinnst</b>');
    expect(html).toContain('zu Ende um 01:10 Uhr');
    expect(html.match(/class="line"/g)).toHaveLength(4);
    expect(html.split('Die Partien')[0]).not.toContain('PC Fuchs');
    expect(html).toContain('PC Fuchs');
    expect(renderToStaticMarkup(<DayView days={[]} me="Anna" />)).toContain('noch keine Partie');
  });
});

describe('Server', () => {
  it('liefert die letzten Runden mit allen Teilnehmern, nur an Mitglieder', async () => {
    const league = new League(openSqlite());
    const [till, anna] = await Promise.all(['Till', 'Anna'].map((n) => league.createAccount(n)));
    const g = league.createGroup(till!.id, 'Donnerstag');
    const play = (t: string, game: TableGame, points: number[]) =>
      league.tables.round({ id: g.id, game, deals: 4, players: [{ name: 'Till', account: till!.secret, computer: false, points: points[0]! }, { name: 'Gerd', account: null, computer: false, points: points[1]! }, { name: 'Fuchs', account: null, computer: true, points: points[2]! }] }, Date.parse(t));
    await play('2026-12-23T20:00:00Z', 'doppelkopf', [3, -1, -2]);
    await play('2026-12-23T23:30:00Z', 'skat', [10, 50, 0]);
    const ask = (who: typeof till) => league.handle('stammtisch-runden', { secret: who!.secret, group: g.id }) as Promise<{ rounds: DayRound[]; more: boolean }>;
    const { rounds, more } = await ask(till);
    expect(more).toBe(false);
    expect(rounds.map((r) => [r.t, r.game, r.deals])).toEqual([['2026-12-23T20:00:00.000Z', 'doppelkopf', 4], ['2026-12-23T23:30:00.000Z', 'skat', 4]]);
    expect(rounds[1]!.players).toEqual([
      { id: till!.id, name: 'Till', guest: false, computer: false, points: 10, won: false },
      { id: 'gast:Gerd', name: 'Gerd', guest: true, computer: false, points: 50, won: true },
      { id: 'computer', name: 'Fuchs', guest: false, computer: true, points: 0, won: false },
    ]);
    expect(groupDays(rounds)).toHaveLength(1);
    expect(league.tables.rounds(g.id, 1)).toMatchObject({ more: true, rounds: [{ game: 'skat' }] });
    await expect(ask(anna)).rejects.toThrow(/nicht in dieser Gruppe/);
  });
});
