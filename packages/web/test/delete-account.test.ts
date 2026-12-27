import { describe, expect, it } from 'vitest';
import { FeedbackStore } from '../../../server/feedback';
import { League } from '../../../server/league';
import { type Operator, deleteAccountPage, privacyPage } from '../../../server/legal';
import { openSqlite } from '../../../server/sqlite-node';
import { emptyData } from '../src/erfolge';

const TABLE = { code: 'ABC234', way: 'server', game: 'skat' };

async function setup() {
  const sql = openSqlite();
  const l = new League(sql, { register: async (s) => `nr-${String(s)}`, send: async () => 'sent' });
  const [till, anna, bert, carla] = (await Promise.all(['Till', 'Anna', 'Bert', 'Carla'].map((n) => l.createAccount(n)))) as [Acc, Acc, Acc, Acc];
  const tables = sql.exec(`SELECT name FROM sqlite_master WHERE type = 'table'`).toArray().map((r) => String(r.name));
  /** Tabellen, in denen der Text irgendwo vorkommt. */
  const where = (text: string) => tables.filter((t) => JSON.stringify(sql.exec(`SELECT * FROM "${t}"`).toArray()).includes(text));
  return { sql, l, till, anna, bert, carla, where };
}
type Acc = { id: string; name: string; secret: string };

describe('Spielerkonto löschen', () => {
  it('entfernt das Konto überall, die anderen behalten ihre Daten', async () => {
    const { sql, l, till, anna, bert, carla, where } = await setup();
    const all = [till, anna, bert, carla];
    const g = l.createGroup(till.id, 'Donnerstag', 1);
    l.joinGroup(bert.id, g.code, 2);
    l.joinGroup(anna.id, g.code, 3);
    l.joinGroup(carla.id, g.code, 4);
    l.voteSeasonEnd(till.id, g.id, true);
    l.mitglieder.vote(till.id, g.id, bert.id, true);
    l.mitglieder.vote(anna.id, g.id, till.id, true);
    await l.record({ keys: all.map((a) => a.name), computer: all.map(() => false), accounts: all.map((a) => a.secret), totals: [10, 5, -5, -10], deals: 16 });
    await l.tables.round({ id: g.id, game: 'doppelkopf', deals: 16, players: all.map((a, i) => ({ name: a.name, account: a.secret, computer: false, points: 10 - i })) });
    l.friends.request(till.id, 'Anna');
    l.friends.answer(anna.id, till.id, true);
    l.friends.request(carla.id, 'Till');
    l.friends.mute(bert.id, till.id, true);
    await l.friends.addDevice(till.id, 'handy');
    await l.friends.invite(till, anna.id, TABLE);
    await l.friends.invite(anna, till.id, TABLE);
    await l.handle('erfolge', { secret: till.secret, data: emptyData() });
    await l.handle('profil', { secret: till.secret, dev: 'geraet1', stats: { skat: { tally: { spiele: 3 }, form: [] } } });
    await l.handle('profil-tisch', { secret: till.secret, code: 'ABC234' });
    for (const t of ['daily', 'daily_skat', 'daily_schafkopf', 'daily_stiche'])
      sql.exec(t === 'daily' ? `INSERT INTO daily VALUES ('2026-01-01', ?, 1, 130, 're', 'normal', 1)` : `INSERT INTO ${t} VALUES ('2026-01-01', ?, 1, 0, '{}', 1)`, till.id);
    sql.exec(`INSERT INTO hands VALUES (?, 'x', 1, '{}', '[]', '{}')`, till.id);
    // Alles, was ein Konto kennt, ist gefüllt (Tabellen ohne Konto-Nummer ausgenommen).
    expect(where(till.id).sort()).toEqual(['accounts', 'daily', 'daily_schafkopf', 'daily_skat', 'daily_stiche', 'erfolge', 'friend_requests', 'friends', 'groups', 'hands', 'hist', 'invite_devices', 'invite_mutes', 'invites', 'members', 'profile_here', 'profile_stats', 'profiles', 'rauswurf', 'score', 'stammtisch_punkte', 'votes']);
    const before = l.groupBoard(anna.id, g.id).players.find((p) => p.id === anna.id);

    expect(await l.handle('konto-loeschen', { secret: till.secret })).toEqual({ ok: true, name: 'Till' });

    expect(where(till.id)).toEqual([]);
    expect(where('Till')).toEqual([]);
    await expect(l.handle('konto', { secret: till.secret })).rejects.toMatchObject({ status: 401 });
    // Die Gruppe gehört jetzt Bert, der am längsten dabei ist.
    expect(l.group(g.id)).toMatchObject({ owner: bert.id, votes: [] });
    expect(l.group(g.id)!.members.map((m) => m.name)).toEqual(['Bert', 'Anna', 'Carla']);
    expect(l.groupBoard(anna.id, g.id).players.find((p) => p.id === anna.id)).toEqual(before);
    const stats = l.tables.stats(g.id).games[0]!;
    expect(stats.players.map((p) => p.name)).toEqual(['Gelöschtes Konto', 'Anna', 'Bert', 'Carla']);
    expect(l.friends.list(anna.id).friends.map((f) => f.name)).toEqual(['Bert', 'Carla']);
    // Der Name ist wieder frei.
    expect((await l.createAccount('Till')).id).not.toBe(till.id);
  });

  it('löscht eine Gruppe ohne weitere Mitglieder ganz, andere Gruppen nicht', async () => {
    const { l, till, anna, where } = await setup();
    const mine = l.createGroup(till.id, 'Allein');
    const other = l.createGroup(anna.id, 'Andere');
    await l.tables.round({ id: mine.id, game: 'skat', deals: 3, players: [{ name: 'Gast Gerd', account: null, computer: false, points: 1 }] });
    await l.tables.here(mine.id, ['Gast Gerd'], true);
    l.deleteAccount(till.id);
    expect(where(mine.id)).toEqual([]);
    expect(where('Gast Gerd')).toEqual([]);
    expect(l.group(other.id)?.owner).toBe(anna.id);
  });

  it('macht Meldungen namenlos; klappt das nicht, bleibt das Konto', async () => {
    const f = new FeedbackStore(openSqlite());
    let broken = true;
    const l = new League(openSqlite(), null, async (id) => {
      if (broken) throw new Error('weg');
      f.forget(id);
    });
    const [till, anna] = [await l.createAccount('Till'), await l.createAccount('Anna')];
    for (const [a, n] of [[till, '1'], [anna, '2']] as const) f.add({ ref: n.repeat(20), device: n.repeat(20), kind: 'fehler', text: 'Knopf klemmt', game: 'spielcode' }, a, true);
    await expect(l.handle('konto-loeschen', { secret: till.secret })).rejects.toThrow();
    expect(await l.find(till.secret)).not.toBeNull();
    broken = false;
    await l.handle('konto-loeschen', { secret: till.secret });
    expect(f.list(false)).toMatchObject([{ name: 'Anna', game: 'spielcode' }, { name: '', account: '', game: '', text: 'Knopf klemmt' }]);
  });
});

describe('Seiten für Datenschutz und Löschung', () => {
  const post = (fields: Record<string, string>) => new Request('https://dk.test/konto-loeschen', { method: 'POST', body: new URLSearchParams(fields) });

  it('löscht nur mit Häkchen und richtigem Code', async () => {
    const { l, till } = await setup();
    const remove = (secret: string) => l.respond(new Request('https://x/', { method: 'POST', body: JSON.stringify({ secret }) }), 'konto-loeschen');
    expect((await deleteAccountPage(post({ code: till.secret }), {}, remove)).status).toBe(400);
    const wrong = await deleteAccountPage(post({ code: 'FALSCHFALSCH', sicher: 'ja' }), {}, remove);
    expect(wrong.status).toBe(401);
    expect(await wrong.text()).toContain('kennt der Server nicht');
    expect(await l.find(till.secret)).not.toBeNull();
    const ok = await deleteAccountPage(post({ code: till.secret.toLowerCase(), sicher: 'ja' }), {}, remove);
    expect(await ok.text()).toContain('„Till“');
    expect(await l.find(till.secret)).toBeNull();
  });

  it('zeigt die Angaben zum Betreiber, ohne sie einen Hinweis', async () => {
    expect(await privacyPage({}, 'https://dk.test').text()).toContain('werden noch ergänzt');
    const o: Operator = { OPERATOR_NAME: 'Erika <Muster>', OPERATOR_ADDRESS: 'Weg 1\n12345 Ort', OPERATOR_EMAIL: 'post@example.org', OPERATOR_AUTHORITY: 'Amt' };
    const html = await privacyPage(o, 'https://dk.test').text();
    expect(html).toContain('Erika &lt;Muster&gt;<br>Weg 1<br>12345 Ort');
    expect(html).toContain('mailto:post@example.org');
    expect(html).not.toContain('werden noch ergänzt');
  });
});
