import { describe, expect, it } from 'vitest';
import { League, LeagueError } from '../../../server/league';
import { openSqlite } from '../../../server/sqlite-node';

const newLeague = () => new League(openSqlite());

async function fourInGroup(l: League) {
  const acc = await Promise.all(['Till', 'Anna', 'Bert', 'Carla', 'Dora'].map((n) => l.createAccount(n)));
  const g = l.createGroup(acc[0]!.id, 'Donnerstagsrunde');
  for (const a of acc.slice(1)) l.joinGroup(a.id, g.code.toLowerCase());
  return { acc, g };
}

const game = (secrets: (string | null)[], totals: number[], computer = secrets.map(() => false)) => ({
  keys: secrets.map((_, i) => (computer[i] ? 'Computer (mittel)' : `P${i}`)),
  computer,
  accounts: secrets,
  totals,
  deals: 16,
});

describe('Spielerkonten', () => {
  it('Konto anlegen, mit Anmeldecode wiederfinden, Namen eindeutig', async () => {
    const l = newLeague();
    const a = await l.createAccount('  Till ');
    expect(a.name).toBe('Till');
    expect(a.secret).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(await l.find(a.secret.toLowerCase().replace(/-/g, ' '))).toEqual({ id: a.id, name: 'Till' });
    expect(await l.find('FALSCHFALSCH')).toBeNull();
    await expect(l.createAccount('till')).rejects.toBeInstanceOf(LeagueError);
    const r = await l.handle('konto', { secret: a.secret });
    expect(r).toMatchObject({ id: a.id, groups: [] });
  });
});

describe('Gruppen, Startwerte und Saisons', () => {
  it('Gruppe wertet nur, wenn alle Menschen am Tisch Mitglieder sind (mindestens 4)', async () => {
    const l = newLeague();
    const { acc, g } = await fourInGroup(l);
    // Startwert mitten in der Saison: Anna beginnt mit 140.
    l.setStart(acc[0]!.id, g.id, acc[1]!.id, 140);
    expect(() => l.setStart(acc[1]!.id, g.id, acc[2]!.id, 130)).toThrow(/angelegt/);
    await l.record(game(acc.slice(0, 4).map((a) => a.secret), [10, 5, -5, -10]));
    const season = l.groupBoard(acc[0]!.id, g.id);
    expect(season.season).toBe(1);
    const anna = season.players.find((p) => p.name === 'Anna')!;
    expect(anna.games).toBe(1);
    expect(anna.rating).toBeGreaterThan(130);
    expect(season.players.find((p) => p.name === 'Dora')).toMatchObject({ games: 0, rating: 120 });
    expect(season.history[acc[0]!.id]).toHaveLength(1);
    // Nach dem ersten Spiel kein Startwert mehr für Anna.
    expect(() => l.setStart(acc[0]!.id, g.id, acc[1]!.id, 100)).toThrow(/schon gespielt/);
    // Mit Gast oder Computer am Tisch: nur global.
    await l.record(game([acc[0]!.secret, acc[1]!.secret, acc[2]!.secret, null], [1, 1, -1, -1]));
    await l.record(game([acc[0]!.secret, acc[1]!.secret, acc[2]!.secret, null], [1, 1, -1, -1], [false, false, false, true]));
    expect(l.groupBoard(acc[0]!.id, g.id).players.find((p) => p.name === 'Till')!.games).toBe(1);
    expect(l.globalBoard(acc[0]!.id).players.find((p) => p.name === 'Till')!.games).toBe(3);
    // Nichtmitglieder sehen die Gruppe nicht.
    const fremd = await l.createAccount('Fremd');
    expect(() => l.groupBoard(fremd.id, g.id)).toThrow(LeagueError);
  });

  it('Vertretung durch den Computer: unter der Hälfte selbst gespielt keine Wertung, sonst anteilig', async () => {
    const l = newLeague();
    const { acc, g } = await fourInGroup(l);
    const secrets = acc.slice(0, 4).map((a) => a.secret);
    await l.record({ ...game(secrets, [20, 0, 0, -20]), shares: [7 / 16, 1, 1, 1] });
    const board = l.groupBoard(acc[0]!.id, g.id);
    expect(board.players.find((p) => p.name === 'Till')).toMatchObject({ games: 0, rating: 120 });
    expect(board.players.find((p) => p.name === 'Carla')!.games).toBe(1);
    await l.record({ ...game(secrets, [20, 0, 0, -20]), shares: [1, 1, 1, 1] });
    await l.record({ ...game(secrets, [20, 0, 0, -20]), shares: [0.5, 1, 1, 1] });
    const h = l.groupBoard(acc[0]!.id, g.id).history[acc[0]!.id]!.map((x) => x.r);
    // Zweites Plus nur halb so groß (gerundet), weil Till nur die Hälfte selbst gespielt hat.
    expect(h).toHaveLength(2);
    expect(h[1]! - h[0]!).toBeGreaterThan(0);
    expect(h[1]! - h[0]!).toBeLessThan(h[0]! - 120);
  });

  it('Saison endet mit 4 Stimmen; danach alle bei 120, die Dauerwertung läuft weiter', async () => {
    const l = newLeague();
    const { acc, g } = await fourInGroup(l);
    await l.record(game(acc.slice(0, 4).map((a) => a.secret), [10, 5, -5, -10]));
    for (let i = 0; i < 3; i++) expect(l.voteSeasonEnd(acc[i]!.id, g.id, true).season).toBe(1);
    expect(l.voteSeasonEnd(acc[1]!.id, g.id, false).votes).toHaveLength(2);
    l.voteSeasonEnd(acc[1]!.id, g.id, true);
    const after = l.voteSeasonEnd(acc[4]!.id, g.id, true);
    expect(after.season).toBe(2);
    expect(after.votes).toEqual([]);
    const s2 = l.groupBoard(acc[0]!.id, g.id);
    expect(s2.players.every((p) => p.rating === 120 && p.games === 0)).toBe(true);
    const s1 = l.groupBoard(acc[0]!.id, g.id, 1);
    expect(s1.players.find((p) => p.name === 'Till')!.rating).toBeGreaterThan(120);
    const dauer = l.groupBoard(acc[0]!.id, g.id, 'dauer');
    expect(dauer.scope).toBe(`g:${g.id}`);
    expect(dauer.players.find((p) => p.name === 'Till')!.rating).toBe(s1.players.find((p) => p.name === 'Till')!.rating);
    await l.record(game(acc.slice(0, 4).map((a) => a.secret), [-10, 5, -5, 10]));
    expect(l.groupBoard(acc[0]!.id, g.id).players.find((p) => p.name === 'Till')!.rating).toBeLessThan(120);
    expect(l.groupBoard(acc[0]!.id, g.id, 'dauer').history[acc[0]!.id]).toHaveLength(2);
  });

  it('HTTP: Fehler kommen als JSON mit Status', async () => {
    const l = newLeague();
    const r = await l.respond(new Request('http://x/liga/konto', { method: 'POST', body: JSON.stringify({ secret: 'NIX' }) }), 'konto');
    expect(r.status).toBe(401);
    expect(((await r.json()) as { error: string }).error).toMatch(/Anmeldecode/);
  });
});
