import { DEFAULT_RULES, DEFAULT_TABLE_SETTINGS, applyAction, createGame, createRng, createSession, dealHands, dealsPlayed, nextGame, randomBotAction, recordGame } from '@doppelkopf/engine';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { League } from '../../../server/league';
import { openSqlite } from '../../../server/sqlite-node';
import { RekordeView } from '../src/components/StammtischRekorde';
import type { TableGame } from '../src/net/protocol';
import { type RoundDetails, dogDeals, dokoDeals, roundDetails, schafkopfDeals, skatDeals } from '../src/net/round-details';
import { type GameRekorde, type RekordKind, type RekordRound, rekordeFrom as rekordeOf } from '../src/stammtisch-rekorde';

const rekordeFrom = (rounds: RekordRound[], members = 3) => rekordeOf(rounds, members);

/** Partie aus „Name: Punkte“; „PC…“ sind Computer, „*“ am Ende Gäste. Jede einen Tag nach der vorigen. */
let day = 0;
function round(game: TableGame, points: Record<string, number>, more: Partial<RekordRound> = {}): RekordRound {
  const best = Math.max(...Object.values(points));
  return {
    t: new Date(Date.UTC(2026, 0, ++day, 20)).toISOString(),
    game,
    players: Object.entries(points).map(([n, p]) => ({ id: n, name: n.replace('*', ''), guest: n.endsWith('*'), computer: n.startsWith('PC'), points: p, won: p === best, soli: 0, soliWon: 0, best: null })),
    duos: [],
    detailed: true,
    ...more,
  };
}
const places = (g: GameRekorde, kind: RekordKind) => g.rekorde.find((r) => r.kind === kind)!.places;
const short = (g: GameRekorde, kind: RekordKind) => places(g, kind).map((p) => [p.rank, p.who.map((w) => w.name).join('+'), p.value]);

describe('Rekorde', () => {
  it('höchster Sieg ist der Vorsprung, je Person der beste, auch bei Minuspunkten und nicht bei Gleichstand', () => {
    const [g] = rekordeFrom([round('romme', { Till: -10, Anna: -60 }), round('romme', { Till: 0, Anna: -30 }), round('romme', { Till: -100, Anna: -80 }), round('romme', { Till: -5, Anna: -5, Ben: -500 })]);
    expect(short(g!, 'sieg')).toEqual([[1, 'Till', 50], [2, 'Anna', 20]]);
    expect(places(g!, 'sieg')[0]!.won).toBe(-10);
    expect(rekordeFrom([round('schwimmen', { Till: 1, Anna: 0 })])[0]!.rekorde.map((r) => r.kind)).toEqual(['serie', 'siege', 'quote', 'partien']);
  });

  it('Serie: Wer fehlt, behält sie, eine Niederlage beendet sie, die längste bleibt stehen', () => {
    const rounds = [
      round('skat', { Till: 9, Anna: 0 }),
      round('skat', { Ben: 9, Anna: 0 }), // Till fehlt
      round('skat', { Till: 9, Ben: 0 }),
      round('skat', { Till: 9, Ben: 0 }),
      round('skat', { Till: 0, Ben: 9 }),
      round('skat', { Till: 0, Ben: 9 }),
    ];
    const [g] = rekordeFrom(rounds);
    expect(places(g!, 'serie')).toMatchObject([
      { rank: 1, value: 3, from: rounds[0]!.t, t: rounds[3]!.t, running: false },
      { rank: 2, value: 2, from: rounds[4]!.t, t: rounds[5]!.t, running: true },
    ]);
  });

  it('Siege, Quote und Partien; gleiche Werte teilen sich den Platz, höchstens drei Plätze', () => {
    const rounds = [...Array(10)].map((_, i) => round('skat', { Till: i < 6 ? 5 : 0, Anna: i < 6 ? 0 : 5, Ben: -1, Cleo: -1 }));
    rounds.push(round('skat', { 'Gerd*': 9, Ben: 0 }));
    const [g] = rekordeFrom(rounds);
    expect(short(g!, 'siege')).toEqual([[1, 'Till', 6], [2, 'Anna', 4], [3, 'Gerd', 1]]);
    // Gerd hat 100 %, aber erst eine Partie.
    expect(short(g!, 'quote')).toEqual([[1, 'Till', 0.6], [2, 'Anna', 0.4]]);
    expect(short(g!, 'partien')).toEqual([[1, 'Ben', 11], [2, 'Till', 10], [2, 'Anna', 10], [2, 'Cleo', 10]]);
  });

  it('zeigt bei vier Mitgliedern vier Plätze, sonst drei', () => {
    const rounds = [round('skat', { Till: 9, Anna: 0, Ben: 0, Cleo: 0 }), round('skat', { Till: 9, Anna: 0, Ben: 0 }), round('skat', { Till: 9, Anna: 0 }), round('skat', { Till: 9, 'Gerd*': 0 })];
    const count = (members: number) => places(rekordeFrom(rounds, members)[0]!, 'partien').map((p) => p.rank);
    expect(count(4)).toEqual([1, 2, 3, 4, 4]);
    expect([count(3), count(5)]).toEqual([[1, 2, 3], [1, 2, 3]]);
  });

  it('Partien mit nur einem Menschen zählen nicht, Computer halten nichts', () => {
    expect(rekordeFrom([round('doppelkopf', { Till: 50, 'PC A': 0 })])).toEqual([]);
    const [g] = rekordeFrom([round('doppelkopf', { Till: 5, Anna: 0, 'PC A': 9 })]);
    expect(g!.rounds).toBe(1);
    for (const k of ['sieg', 'serie', 'siege'] as const) expect(places(g!, k)).toEqual([]);
  });

  it('Bestes Duo nach Quote ab 10 gemeinsamen Spielen, egal in welcher Reihenfolge das Paar steht', () => {
    const duos = [{ a: 'Till', b: 'Anna', games: 6, wins: 5 }, { a: 'Ben', b: 'Anna', games: 9, wins: 9 }, { a: 'Ben', b: 'Till', games: 12, wins: 6 }];
    const p = { Till: 1, Anna: 0, Ben: 0 };
    const [g] = rekordeFrom([round('doppelkopf', p, { duos }), round('doppelkopf', p, { duos: [{ a: 'Anna', b: 'Till', games: 4, wins: 3 }] })]);
    expect(short(g!, 'duo')).toEqual([[1, 'Anna+Till', 0.8], [2, 'Ben+Till', 0.5]]);
  });

  it('mehrere Spiele: das letzte zuerst, dann alle zusammen; ältere Partien ohne Soli werden genannt', () => {
    const rounds = [round('doppelkopf', { Till: 5, Anna: 0 }, { detailed: false }), round('doppelkopf', { Till: 5, Anna: 0 }), round('maumau', { Till: 0, Anna: -9 }, { detailed: false })];
    const all = rekordeFrom(rounds);
    expect(all.map((g) => [g.game, g.rounds, g.detailsFrom])).toEqual([['maumau', 1, undefined], ['doppelkopf', 2, rounds[1]!.t], ['alle', 3, undefined]]);
    expect(short(all[2]!, 'serie')).toEqual([[1, 'Till', 3]]);
    expect(rekordeFrom([rounds[0]!])[0]!.detailsFrom).toBeNull();
  });
});

describe('Einzelne Spiele', () => {
  it('Doppelkopf: passt an echten Spielen zu Punkten und Parteien', () => {
    const rules = { ...DEFAULT_RULES, schweineStacked: false };
    let s = createSession(['A', 'B', 'C', 'D', 'E'], { ...DEFAULT_TABLE_SETTINGS, playerCount: 5, rounds: 24, rules });
    const rng = createRng(7);
    for (let i = 0; !s.finished; i++) {
      const next = nextGame(s)!;
      let g = createGame(next.config, dealHands(500 + i));
      while (g.phase !== 'finished') g = applyAction(g, randomBotAction(g, rng, { reservationRate: 0.3 })!);
      s = recordGame(s, g, next);
    }
    const deals = dokoDeals(s);
    expect(deals).toHaveLength(dealsPlayed(s));
    expect(deals.some((d) => d.solo?.won) && deals.some((d) => d.solo && !d.solo.won)).toBe(true);
    for (const d of deals) {
      expect(d.scores.filter((x) => x === null)).toHaveLength(1);
      if (d.solo) expect([d.pairs, d.scores[d.solo.by]! > 0]).toEqual([[], d.solo.won]);
      // Partner bekommen dieselben Punkte.
      for (const { who } of d.pairs) expect(d.scores[who[0]]).toBe(d.scores[who[1]]);
    }
    const sum = roundDetails(deals, 5);
    expect(sum.duos.reduce((n, d) => n + d.games, 0)).toBe(deals.reduce((n, d) => n + d.pairs.length, 0));
    expect(sum.duos.every((d) => d.who[0] < d.who[1]) && sum.duos.length).toBe(10);
    // Wer nach fünf Spielen einen Computer ablöst, bekommt dessen Spiele nicht.
    const late = dokoDeals({ ...s, joined: [{ games: 5, stood: 4 }, null, null, null, null] });
    const before = dealsPlayed({ ...s, games: s.games.slice(0, 5) });
    expect(late.slice(0, before).every((d) => d.scores[0] === null && d.solo?.by !== 0 && d.pairs.every((p) => !p.who.includes(0)))).toBe(true);
    expect(late.slice(before)).toEqual(deals.slice(before));
  });

  it('Skat, Schafkopf und Dog', () => {
    const skat = (result: object) => ({ seatPlayers: [1, 2, 3], report: { result: { type: 'spiel', soloist: 0, won: true, scores: [70, 0, 0], ...result } } });
    const list = { players: [0, 1, 2, 3], games: [skat({}), skat({ type: 'eingepasst', soloist: null }), skat({ won: false, scores: [-90, 40, 40] }), skat({ type: 'ramsch', soloist: null, scores: [0, -50, 0] })] };
    const sum = roundDetails(skatDeals(list as never), 4);
    expect(sum).toEqual({ players: [{ soli: 0, soliWon: 0, best: null }, { soli: 2, soliWon: 1, best: 70 }, { soli: 0, soliWon: 0, best: 40 }, { soli: 0, soliWon: 0, best: 40 }], duos: [] });

    const sk = { type: 'spiel', declarer: 1, partner: 3, won: false, scores: [10, -10, 10, -10], contract: { type: 'ruf', suit: 'pik' } };
    const [ruf, wenz, pass] = schafkopfDeals({ games: [sk, { ...sk, partner: null, contract: { type: 'wenz' } }, { ...sk, type: 'eingepasst', declarer: null, contract: null }] } as never);
    expect(ruf!.pairs).toEqual([{ who: [1, 3], won: false }, { who: [0, 2], won: true }]);
    expect([wenz!.pairs, wenz!.solo, pass!.solo]).toEqual([[], { by: 1, won: false }, undefined]);

    // Teilnehmer 0 und 1 sitzen sich gegenüber und haben gewonnen.
    const dog = { place: [0, 2, 1, 3], players: [0, 1, 2, 3] as never, teams: true, winners: [0, 2] };
    expect(dogDeals(dog)[0]!.pairs).toEqual([{ who: [0, 1], won: true }, { who: [2, 3], won: false }]);
    expect(dogDeals({ ...dog, teams: false })[0]!.pairs).toEqual([]);
  });
});

describe('Server und Ansicht', () => {
  it('speichert Soli und Duos, nennt den heutigen Namen und vergisst gelöschte Konten', async () => {
    const league = new League(openSqlite());
    const [till, anna] = await Promise.all(['Till', 'Anna'].map((n) => league.createAccount(n)));
    const g = league.createGroup(till!.id, 'Donnerstag');
    league.joinGroup(anna!.id, g.code);
    const play = (points: number[], details?: RoundDetails) =>
      league.tables.round({ id: g.id, game: 'doppelkopf', deals: 16, players: [['Till', till!.secret], ['Anna', anna!.secret], ['Fuchs', null]].map(([name, account], i) => ({ name: name!, account: account!, computer: i === 2, points: points[i]! })), ...(details ? { details } : {}) }, Date.UTC(2026, 11, 20 + points[0]!, 20));
    await play([1, 0, 0]);
    await play([2, 0, 0], {
      players: [{ soli: 3, soliWon: 2, best: 12 }, { soli: 0, soliWon: 0, best: null }, { soli: 9, soliWon: 9, best: 99 }],
      duos: [{ who: [0, 1], games: 10, wins: 7 }, { who: [0, 2], games: 10, wins: 10 }],
    });
    league.rename(anna!.id, 'Änne');
    const ask = async () => (await league.handle('stammtisch-rekorde', { secret: till!.secret, group: g.id })) as { games: GameRekorde[] };
    const { games } = await ask();
    expect(games[0]!.detailsFrom).toBe('2026-12-22T20:00:00.000Z');
    expect(short(games[0]!, 'soli')).toEqual([[1, 'Till', 3]]);
    expect(short(games[0]!, 'spiel')).toEqual([[1, 'Till', 12]]);
    expect(places(games[0]!, 'duo')).toMatchObject([{ value: 0.7, won: 7, of: 10 }]);
    const html = renderToStaticMarkup(<RekordeView games={games} me={till!.id} />);
    for (const text of ['Höchster Sieg', '2 Siege', 'läuft noch', '2 davon gewonnen', 'Bestes Duo', '70 %', '7 von 10 gemeinsamen Runden gewonnen', 'Zählt ab 10 Partien', 'zählen erst seit dem 22.12.26']) expect(html).toContain(text);
    expect(html).toContain('Du und Änne');
    expect(html).not.toContain('Fuchs');
    league.deleteAccount(anna!.id);
    const after = JSON.stringify((await ask()).games);
    expect(after).toContain('Gelöschtes Konto');
    expect(after).toContain('"duo","places":[{"who"');
    expect(after).not.toContain(anna!.id);
    expect(renderToStaticMarkup(<RekordeView games={[]} me="" />)).toContain('mindestens zwei von euch');
  });
});
