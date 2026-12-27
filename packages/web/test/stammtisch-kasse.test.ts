import { describe, expect, it } from 'vitest';
import { League } from '../../../server/league';
import { openSqlite } from '../../../server/sqlite-node';
import type { TableGame } from '../src/net/protocol';
import { DEFAULT_KASSE, type KasseRules, type KasseSetup, type KasseView, cleanKasse, contributions, euro, kasseLines, parseEuro } from '../src/stammtisch-kasse';

const RULES: KasseRules = { mode: 'minus', cents: { doppelkopf: 5, skat: 0.5, stiche: 1, dog: 50 }, max: 0, guests: true };
const pay = (game: TableGame, points: number[], over: Partial<KasseRules> = {}) => contributions(game, points.map((p) => ({ points: p, computer: false, guest: false })), { ...RULES, ...over });

describe('Beiträge zur Stammtischkasse', () => {
  it('rechnet Minuspunkte oder den Abstand zum Besten in Cent um', () => {
    expect(pay('doppelkopf', [10, 4, -6, -8])).toEqual([0, 0, 30, 40]);
    expect(pay('doppelkopf', [10, 4, -6, -8], { mode: 'abstand' })).toEqual([0, 30, 80, 90]);
    expect(pay('doppelkopf', [10, 4, -6, -8], { max: 35 })).toEqual([0, 0, 30, 35]);
    expect(pay('skat', [100, -25, -48])).toEqual([0, 13, 24]);
    // Ohne Minuspunkte zählt immer der Abstand, ohne Punkte die verlorene Partie.
    expect(pay('stiche', [30, 12])).toEqual([0, 18]);
    expect(pay('dog', [1, 0, 1, 0])).toEqual([0, 50, 0, 50]);
    // Kein Satz: zählt nicht.
    expect(pay('romme', [-10, -80])).toEqual([0, 0]);
  });

  it('lässt Computer nie zahlen, Gäste nach Regel und niemanden allein gegen Computer', () => {
    const four = [{ points: -4, computer: false, guest: false }, { points: -6, computer: false, guest: true }, { points: -2, computer: true, guest: false }, { points: 12, computer: true, guest: false }];
    expect(contributions('doppelkopf', four, RULES)).toEqual([20, 30, 0, 0]);
    expect(contributions('doppelkopf', four, { ...RULES, guests: false })).toEqual([20, 0, 0, 0]);
    // Der Abstand gilt unter Menschen.
    expect(contributions('doppelkopf', four, { ...RULES, mode: 'abstand' })).toEqual([0, 10, 0, 0]);
    expect(contributions('doppelkopf', [four[0]!, four[2]!, four[3]!], RULES)).toEqual([0, 0, 0]);
  });

  it('prüft Regeln und Beträge', () => {
    expect(cleanKasse(DEFAULT_KASSE)).toEqual(DEFAULT_KASSE);
    const bad = (rules: object) => cleanKasse({ on: true, rules: { ...RULES, ...rules } });
    for (const x of [{ mode: 'x' }, { cents: { skat: -1 } }, { cents: { skat: NaN } }, { cents: { skat: 1001 } }, { max: -1 }, { max: 1.5 }, { guests: 1 }]) expect(bad(x)).toBeNull();
    expect(bad({ cents: { skat: 0.25, dog: 0, fremd: 3 } })!.rules.cents).toEqual({ skat: 0.3 });
    expect([parseEuro('1,5'), parseEuro('2.05 €'), parseEuro('3'), parseEuro('-1'), parseEuro('1,234'), parseEuro('')]).toEqual([150, 205, 300, null, null, null]);
    expect(euro(1234)).toBe('12,34 €');
    expect(kasseLines({ on: true, rules: RULES })).toEqual(['Jeder zahlt seine Minuspunkte', 'Doppelkopf: 5 Cent je Punkt', 'Skat: 0,5 Cent je Punkt', 'Stiche ansagen: 1 Cent je Punkt', 'Dog: 50 Cent je verlorener Partie', 'Kein Höchstbetrag', 'Gäste zahlen mit']);
  });
});

describe('Buchführung der Stammtischkasse', () => {
  async function setup() {
    const sql = openSqlite();
    const league = new League(sql);
    const [till, anna, ben] = (await Promise.all(['Till', 'Anna', 'Ben'].map((n) => league.createAccount(n)))) as { id: string; secret: string }[];
    const g = league.createGroup(till!.id, 'Donnerstag');
    league.joinGroup(anna!.id, g.code);
    const round = (points: number[], t: number) =>
      league.tables.round({ id: g.id, game: 'doppelkopf', deals: 4, players: [till!.secret, anna!.secret, null, null].map((account, i) => ({ name: ['Till', 'Anna', 'Gerd', 'Bot'][i]!, account, computer: i === 3, points: points[i]! })) }, t);
    const ask = (who: { secret: string }, op: string, body: object = {}) => league.handle(op, { secret: who.secret, group: g.id, ...body }) as Promise<KasseView>;
    const set = (over: Partial<KasseSetup>) => league.tables.kasse.save(g.id, { on: true, rules: RULES, ...over });
    return { sql, league, till: till!, anna: anna!, ben: ben!, g, round, ask, set };
  }

  it('ist zunächst aus und bucht erst danach, mit den Regeln der jeweiligen Zeit', async () => {
    const { till, round, ask, set } = await setup();
    await round([5, -5, -3, 3], 1);
    expect(await ask(till, 'stammtisch-kasse')).toEqual({ setup: DEFAULT_KASSE, players: [], recent: [], payments: [] });
    set({});
    await round([5, -5, -3, 3], 2);
    set({ rules: { ...RULES, cents: { doppelkopf: 10 } } });
    await round([-1, -2, 0, 3], 3);
    set({ on: false });
    await round([-9, 9, 0, 0], 4);
    const v = await ask(till, 'stammtisch-kasse');
    expect(v.players).toMatchObject([
      { name: 'Anna', guest: false, rounds: 2, owed: 45, paid: 0 },
      { name: 'Gerd', guest: true, rounds: 1, owed: 15, paid: 0 },
      { name: 'Till', guest: false, rounds: 1, owed: 10, paid: 0 },
    ]);
    expect(v.recent.map((r) => r.players)).toEqual([[{ name: 'Anna', cents: 20 }, { name: 'Till', cents: 10 }], [{ name: 'Anna', cents: 25 }, { name: 'Gerd', cents: 15 }]]);
  });

  it('trägt Zahlungen ein und streicht sie wieder, nur für Mitglieder', async () => {
    const { till, anna, ben, round, ask, set } = await setup();
    set({});
    await round([5, -5, -3, 3], 1);
    let v = await ask(till, 'stammtisch-kasse-zahlung', { who: 'gast:Gerd', cents: 15 });
    expect(v.players.map((p) => [p.name, p.owed - p.paid])).toEqual([['Anna', 25], ['Gerd', 0]]);
    expect(v.payments).toMatchObject([{ name: 'Gerd', cents: 15, by: 'Till', void: null }]);
    v = await ask(anna, 'stammtisch-kasse-streichen', { id: v.payments[0]!.id });
    expect(v.players.find((p) => p.name === 'Gerd')!.paid).toBe(0);
    expect(v.payments).toMatchObject([{ by: 'Till', void: 'Anna' }]);
    for (const cents of [0, -5, 1.5, '20', 100_001]) await expect(ask(till, 'stammtisch-kasse-zahlung', { who: anna.id, cents })).rejects.toMatchObject({ status: 400 });
    await expect(ask(till, 'stammtisch-kasse-zahlung', { who: ben.id, cents: 5 })).rejects.toMatchObject({ status: 404 });
    for (const op of ['stammtisch-kasse', 'stammtisch-kasse-zahlung', 'stammtisch-kasse-streichen']) await expect(ask(ben, op, { who: anna.id, cents: 5, id: 1 })).rejects.toMatchObject({ status: 403 });
  });

  it('behält Beträge gelöschter Konten ohne Namen und verschwindet mit der Gruppe', async () => {
    const { sql, league, till, anna, round, ask, set } = await setup();
    set({});
    await round([5, -5, -3, 3], 1);
    const { payments } = await ask(anna, 'stammtisch-kasse-zahlung', { who: anna.id, cents: 10 });
    await ask(anna, 'stammtisch-kasse-streichen', { id: payments[0]!.id });
    await ask(anna, 'stammtisch-kasse-zahlung', { who: anna.id, cents: 5 });
    await league.handle('konto-loeschen', { secret: anna.secret });
    const v = await ask(till, 'stammtisch-kasse');
    expect(v.players[0]).toMatchObject({ name: 'Gelöschtes Konto', owed: 25, paid: 5 });
    expect(v.payments[1]).toMatchObject({ name: 'Gelöschtes Konto', by: 'Gelöschtes Konto', void: 'Gelöschtes Konto' });
    const all = () => ['kasse_regeln', 'kasse_beitraege', 'kasse_zahlungen'].map((t) => sql.exec(`SELECT * FROM ${t}`).toArray());
    expect(JSON.stringify(all())).not.toMatch(new RegExp(`Anna|${anna.id}`));
    await league.handle('konto-loeschen', { secret: till.secret });
    expect(all()).toEqual([[], [], []]);
  });
});
