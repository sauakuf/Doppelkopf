import { describe, expect, it } from 'vitest';
import { League } from '../../../server/league';
import { openSqlite } from '../../../server/sqlite-node';
import { type MemberList, removalVotes } from '../src/stammtisch';

const DAY = 24 * 60 * 60 * 1000;

async function setup(n: number) {
  const l = new League(openSqlite());
  const acc = await Promise.all(['Till', 'Anna', 'Bert', 'Carla', 'Dora'].slice(0, n).map((x) => l.createAccount(x)));
  const g = l.createGroup(acc[0]!.id, 'Donnerstag', 1);
  acc.slice(1).forEach((a, i) => l.joinGroup(a.id, g.code, i + 2));
  const ids = acc.map((a) => a.id);
  const names = () => l.group(g.id)!.members.map((m) => m.name);
  const ask = (i: number, op: string, body: Record<string, unknown> = {}) => l.handle(op, { secret: acc[i]!.secret, group: g.id, ...body }) as Promise<MemberList>;
  return { l, g, ids, names, ask };
}

describe('Mitglieder entfernen', () => {
  it('braucht mehr als die Hälfte der übrigen, mindestens zwei', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(removalVotes)).toEqual([null, null, 2, 2, 3, 3, 4]);
  });

  it('entfernt mit genug Stimmen und lässt erst nach dem Zulassen wieder herein', async () => {
    const { l, g, ids, names, ask } = await setup(4);
    expect((await ask(1, 'mitglied-entfernen', { member: ids[3] })).members[3]!.against).toEqual([ids[1]]);
    // Zweimal stimmen zählt einmal, zurücknehmen geht.
    await ask(1, 'mitglied-entfernen', { member: ids[3] });
    await ask(1, 'mitglied-entfernen', { member: ids[3], vote: false });
    await ask(2, 'mitglied-entfernen', { member: ids[3] });
    expect(names()).toContain('Carla');
    const voting = (i: number) => l.tables.list(ids[i]!).tables[0]!.voting;
    expect([0, 1, 2, 3].map(voting)).toEqual([true, true, false, false]);
    const after = await ask(0, 'mitglied-entfernen', { member: ids[3] });
    expect(after.removed).toEqual([{ id: ids[3], name: 'Carla' }]);
    expect(names()).toEqual(['Till', 'Anna', 'Bert']);
    expect(voting(1)).toBe(false);
    expect(() => l.joinGroup(ids[3]!, g.code)).toThrow(/entfernt/);
    await expect(ask(3, 'mitglied-zulassen', { member: ids[3] })).rejects.toThrow(/nicht in dieser Gruppe/);
    expect((await ask(1, 'mitglied-zulassen', { member: ids[3] })).removed).toEqual([]);
    l.joinGroup(ids[3]!, g.code);
    expect(names()).toContain('Carla');
    // Die alten Stimmen gelten nicht noch einmal.
    expect((await ask(0, 'mitglieder')).members.every((m) => m.against.length === 0)).toBe(true);
  });

  it('geht nicht zu zweit, nicht gegen sich selbst und nicht als Fremder', async () => {
    const { l, ids, ask } = await setup(2);
    await expect(ask(0, 'mitglied-entfernen', { member: ids[1] })).rejects.toThrow(/Zu zweit/);
    await expect(ask(0, 'mitglied-entfernen', { member: ids[0] })).rejects.toThrow(/selbst/);
    const fremd = await l.createAccount('Fremd');
    expect(() => l.mitglieder.vote(fremd.id, l.groupsOf(ids[0]!)[0]!.id, ids[1]!, true)).toThrow(/nicht in dieser Gruppe/);
  });

  it('lässt Stimmen nach 14 Tagen verfallen', async () => {
    const { l, g, ids, names } = await setup(3);
    l.mitglieder.vote(ids[0]!, g.id, ids[2]!, true, 0);
    l.mitglieder.vote(ids[1]!, g.id, ids[2]!, true, 15 * DAY);
    expect(names()).toContain('Bert');
    l.mitglieder.vote(ids[0]!, g.id, ids[2]!, true, 16 * DAY);
    expect(names()).toEqual(['Till', 'Anna']);
  });

  it('zählt neu aus, wenn jemand geht', async () => {
    const { l, g, ids, names } = await setup(5);
    // Zu fünft braucht es drei Stimmen, zu viert nur noch zwei.
    for (const i of [0, 1]) l.mitglieder.vote(ids[i]!, g.id, ids[4]!, true);
    expect(names()).toHaveLength(5);
    l.leaveGroup(ids[2]!, g.id);
    expect(names()).toEqual(['Till', 'Anna', 'Carla']);
  });
});

describe('Stammtisch übergeben', () => {
  it('an ein Mitglied; nur der Besitzer darf das', async () => {
    const { l, g, ids, names, ask } = await setup(3);
    await expect(ask(1, 'mitglied-besitz', { member: ids[1] })).rejects.toThrow(/Übergeben kann nur/);
    await expect(ask(0, 'mitglied-besitz')).rejects.toThrow(/An wen/);
    await expect(ask(0, 'mitglied-besitz', { member: 'NIEMAND' })).rejects.toThrow(/nicht mehr/);
    expect((await ask(0, 'mitglied-besitz', { member: ids[1] })).owner).toBe(ids[1]);
    expect(() => l.setStart(ids[0]!, g.id, ids[2]!, 130)).toThrow(/gehört/);
    l.setStart(ids[1]!, g.id, ids[2]!, 130);
    l.leaveGroup(ids[0]!, g.id);
    expect(l.group(g.id)!.owner).toBe(ids[1]);
    expect(names()).toEqual(['Anna', 'Bert']);
  });

  it('an alle: Dann legt jedes Mitglied Startwerte fest', async () => {
    const { l, g, ids, ask } = await setup(3);
    expect((await ask(0, 'mitglied-besitz', { member: '' })).owner).toBe('');
    l.setStart(ids[2]!, g.id, ids[1]!, 130);
    expect(l.group(g.id)!.members[1]!.start).toBe(130);
    await expect(ask(0, 'mitglied-besitz', { member: ids[0] })).rejects.toThrow(/schon allen/);
  });

  it('Geht der Besitzer oder wird er entfernt, gehört der Stammtisch allen', async () => {
    const a = await setup(3);
    await a.ask(0, 'gruppe-verlassen');
    expect(a.l.group(a.g.id)).toMatchObject({ owner: '' });
    // Wer selbst gegangen ist, darf mit dem Code zurück, bekommt ihn aber nicht wieder.
    expect(a.l.joinGroup(a.ids[0]!, a.g.code).owner).toBe('');
    const b = await setup(3);
    for (const i of [1, 2]) b.l.mitglieder.vote(b.ids[i]!, b.g.id, b.ids[0]!, true);
    expect(b.l.group(b.g.id)).toMatchObject({ owner: '' });
    expect(b.names()).toEqual(['Anna', 'Bert']);
  });
});
