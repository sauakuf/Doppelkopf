import { describe, expect, it, vi } from 'vitest';
import type { InvitePush } from '../../../server/friends';
import { League } from '../../../server/league';
import { PushService } from '../../../server/push';
import { PushStore } from '../../../server/push-store';
import { openSqlite } from '../../../server/sqlite-node';
import { liga } from '../src/account';
import { type PushNote, inviteMessage } from '../src/net/push-texts';
import { parseTableLink } from '../src/table-link';

const MIN = 60_000;
const TABLE = { code: 'ABC234', way: 'server', game: 'skat' };

async function setup() {
  const sent: { id: string; note: PushNote }[] = [];
  const dead = new Set<string>();
  const push: InvitePush = {
    register: async (sub) => (typeof sub === 'string' ? `nr-${sub}` : null),
    send: async (id, note) => (dead.has(id) ? 'gone' : (sent.push({ id, note }), 'sent')),
  };
  const l = new League(openSqlite(), push);
  const [till, anna, bert] = await Promise.all(['Till', 'Anna', 'Bert'].map((n) => l.createAccount(n)));
  return { l, f: l.friends, sent, dead, till: till!, anna: anna!, bert: bert! };
}

describe('Freunde einladen', () => {
  it('Einladen geht erst nach Zustimmung; die Anfrage selbst benachrichtigt niemanden', async () => {
    const { l, f, sent, till, anna } = await setup();
    await f.addDevice(anna.id, 'handy');
    await expect(f.invite(till, anna.id, TABLE)).rejects.toMatchObject({ status: 403 });
    expect(f.request(till.id, ' anna ').waiting).toEqual([{ id: anna.id, name: 'Anna' }]);
    await expect(f.invite(till, anna.id, TABLE)).rejects.toMatchObject({ status: 403 });
    expect(sent).toHaveLength(0);
    expect(f.invites(anna.id).requests).toBe(1);
    expect(f.answer(anna.id, till.id, true).friends).toMatchObject([{ name: 'Till', friend: true, push: false }]);
    expect(f.list(till.id)).toMatchObject({ friends: [{ name: 'Anna', push: true }], waiting: [], requests: [] });
    // Über die Anfrage /liga/einladen: Text und Link baut der Server, fremde Angaben gehen nicht mit.
    expect(await l.handle('einladen', { secret: till.secret, id: anna.id, ...TABLE, url: 'https://boese.example', name: 'Chef' })).toEqual({ push: true });
    expect(sent).toEqual([{ id: 'nr-handy', note: { title: 'Till lädt dich ein', body: 'Skat, Tisch ABC234. Öffnen und mitspielen.', tag: 'doppelkopf-ABC234', code: 'ABC234', url: './?tisch=ABC234' } }]);
    expect(f.invites(anna.id).invites).toMatchObject([{ name: 'Till', code: 'ABC234', way: 'server', game: 'skat' }]);
    expect(f.close(anna.id, 'ABC234').invites).toEqual([]);
  });

  it('Umlaute werden gefunden, egal wie das Gerät sie speichert', async () => {
    const { l, f, till } = await setup();
    const joerg = await l.createAccount('Jo\u0308rg');
    expect(joerg.name).toBe('J\u00f6rg');
    await expect(l.createAccount('J\u00f6rg')).rejects.toMatchObject({ status: 409 });
    expect(() => f.request(till.id, 'Joerg')).toThrow(/noch keins/);
    expect(f.request(till.id, 'jo\u0308rg').waiting).toEqual([{ id: joerg.id, name: 'J\u00f6rg' }]);
  });

  it('Zu viele Anfragen: Die App sagt, dass man warten soll', async () => {
    vi.stubGlobal('fetch', async () => new Response('Zu viele Anfragen', { status: 429 }));
    await expect(liga('https://x.example', 'konto-neu').finally(() => vi.unstubAllGlobals())).rejects.toMatchObject({ status: 429, message: 'Zu viele Anfragen, bitte kurz warten.' });
  });

  it('Abgelehnt oder entfernt: Der andere merkt es nicht und kann nicht noch einmal fragen', async () => {
    const { f, till, anna } = await setup();
    f.request(till.id, 'Anna');
    f.answer(anna.id, till.id, false);
    const waiting = [{ id: anna.id, name: 'Anna' }];
    expect(f.list(till.id).waiting).toEqual(waiting);
    // Noch einmal fragen, auch nach dem Zurücknehmen: Anna sieht nichts davon.
    expect(f.request(till.id, 'Anna').waiting).toEqual(waiting);
    expect(f.remove(till.id, anna.id).waiting).toEqual([]);
    expect(f.request(till.id, 'Anna').waiting).toEqual(waiting);
    expect(f.list(anna.id).requests).toEqual([]);
    // Anna darf es sich anders überlegen: Till muss dann zustimmen.
    f.request(anna.id, 'Till');
    expect(f.answer(till.id, anna.id, true).friends).toHaveLength(1);
    f.remove(anna.id, till.id);
    expect(f.list(till.id)).toEqual({ friends: [], requests: [], waiting: [] });
    f.request(till.id, 'Anna');
    expect(f.list(anna.id).requests).toEqual([]);
    await expect(f.invite(till, anna.id, TABLE)).rejects.toMatchObject({ status: 403 });
  });

  it('Fragen beide, sind sie gleich befreundet', async () => {
    const { f, till, anna } = await setup();
    f.request(till.id, 'Anna');
    expect(f.request(anna.id, 'Till')).toMatchObject({ friends: [{ name: 'Till' }], requests: [], waiting: [] });
    expect(() => f.request(anna.id, 'Till')).toThrow(/schon befreundet/);
    expect(() => f.request(anna.id, 'Anna')).toThrow(/selbst/);
    expect(() => f.request(anna.id, 'Niemand')).toThrow(/gibt es nicht/);
  });

  it('Mitglieder derselben Gruppe sind einladbar, stumm heißt keine Meldung und keine Anzeige', async () => {
    const { l, f, sent, till, anna, bert } = await setup();
    const g = l.createGroup(till.id, 'Runde');
    l.joinGroup(anna.id, g.code);
    await f.addDevice(anna.id, 'handy');
    expect(f.list(till.id).friends).toMatchObject([{ name: 'Anna', friend: false, push: true }]);
    f.mute(anna.id, till.id, true);
    // Für Till sieht es aus wie bei jemandem ohne Benachrichtigungen.
    expect(f.list(till.id).friends).toMatchObject([{ name: 'Anna', push: false, muted: false }]);
    expect(await f.invite(till, anna.id, TABLE)).toEqual({ push: false });
    expect(sent).toHaveLength(0);
    expect(f.invites(anna.id).invites).toEqual([]);
    f.mute(anna.id, till.id, false);
    expect(await f.invite(till, anna.id, TABLE, Date.now() + 4 * MIN)).toEqual({ push: true });
    await expect(f.invite(bert, anna.id, TABLE)).rejects.toMatchObject({ status: 403 });
  });

  it('bremst: alle 3 Minuten, 10 am Tag, und nach einer Stunde ist die Einladung weg', async () => {
    const { l, f, sent, till, anna } = await setup();
    l.joinGroup(anna.id, l.createGroup(till.id, 'Runde').code);
    await f.addDevice(anna.id, 'handy');
    let now = 1_800_000_000_000;
    await f.invite(till, anna.id, TABLE, now);
    await expect(f.invite(till, anna.id, { ...TABLE, code: 'XYZ789' }, now + MIN)).rejects.toMatchObject({ status: 429 });
    expect(f.invites(anna.id, now + 59 * MIN).invites).toHaveLength(1);
    expect(f.invites(anna.id, now + 61 * MIN).invites).toHaveLength(0);
    for (let i = 1; i < 10; i++) await f.invite(till, anna.id, TABLE, (now += 4 * MIN));
    expect(f.invites(anna.id, now).invites).toHaveLength(1);
    await expect(f.invite(till, anna.id, TABLE, now + 4 * MIN)).rejects.toThrow(/heute/);
    expect(sent).toHaveLength(10);
    await f.invite(till, anna.id, TABLE, now + 25 * 60 * MIN);
  });

  it('Geräte: nur mit vollständigem Abo, je Gerät ein Konto, abgelaufene fallen heraus', async () => {
    const { l, f, sent, dead, till, anna, bert } = await setup();
    const g = l.createGroup(till.id, 'Runde');
    for (const a of [anna, bert]) l.joinGroup(a.id, g.code);
    expect(await f.addDevice(anna.id, { id: 'nr-handy' })).toEqual({ ok: false });
    await f.addDevice(anna.id, 'handy');
    await f.addDevice(bert.id, 'handy');
    expect(await f.invite(till, anna.id, TABLE)).toEqual({ push: false });
    dead.add('nr-handy');
    expect(await f.invite(till, bert.id, TABLE)).toEqual({ push: false });
    expect(f.list(till.id).friends.map((x) => x.push)).toEqual([false, false]);
    expect(sent).toHaveLength(0);
  });

  it('nimmt nur echte Tische an', async () => {
    const { l, f, till, anna } = await setup();
    l.joinGroup(anna.id, l.createGroup(till.id, 'Runde').code);
    for (const t of [{ code: 'abc' }, { code: 'ABC234' }, { code: 'ABC234', way: 'https' }, { code: 'ABC234/../x', way: 'server' }]) await expect(f.invite(till, anna.id, t)).rejects.toMatchObject({ status: 400 });
  });

  it('Der Link in der Meldung ist der Link zum Tisch', () => {
    for (const way of ['server', 'p2p'] as const) expect(parseTableLink(inviteMessage('Till', { code: 'ABC234', way, game: null }).url!)).toEqual({ code: 'ABC234', way });
  });

  it('Von außen lässt sich über /push/notify keine Einladung verschicken', async () => {
    const svc = new PushService(openSqlite(), async () => ({ status: 201 }));
    const r = await svc.respond(new Request('https://x/', { method: 'POST', body: JSON.stringify({ id: 'x', kind: 'invite', code: 'ABC234' }) }), 'notify', 'x');
    expect(r.status).toBe(400);
    const store = new PushStore({ storage: { sql: openSqlite() } } as unknown as ConstructorParameters<typeof PushStore>[0]);
    expect((await store.fetch(new Request('https://push/push/invite', { method: 'POST', body: '{}' }))).status).toBe(404);
  });
});
