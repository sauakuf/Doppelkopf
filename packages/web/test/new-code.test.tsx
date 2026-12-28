// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { League } from '../../../server/league';
import { openSqlite } from '../../../server/sqlite-node';
import { loadAccount } from '../src/account';
import { AccountSetup } from '../src/components/AccountSetup';
import { CodePending } from '../src/components/NewCode';
import { codeVotes } from '../src/net/new-code-rules';
import type { PushNote } from '../src/net/push-texts';
import type { MemberList } from '../src/stammtisch';

const DAY = 24 * 60 * 60_000;
const NAMES = ['Till', 'Anna', 'Bert', 'Carla', 'Dora', 'Emil'];

/** Stammtisch mit `n` Mitgliedern, alle seit Tag 0 dabei; Till (0) hat seinen Code verloren. */
async function setup(n: number) {
  const sent: { id: string; note: PushNote; ttl?: number }[] = [];
  const sql = openSqlite();
  const l = new League(sql, { register: async (s) => `nr-${String(s)}`, send: async (id, note, ttl) => (sent.push({ id, note, ttl }), 'sent') });
  const acc = await Promise.all(NAMES.slice(0, n).map((x) => l.createAccount(x, 0)));
  const g = l.createGroup(acc[0]!.id, 'Donnerstag', 0);
  acc.slice(1).forEach((a) => l.joinGroup(a.id, g.code, 0));
  const vote = (i: number, number: string, now: number) => l.neuerCode.vote(acc[i]!.id, g.id, acc[0]!.id, true, number, now);
  return { l, sql, g, acc, sent, n: l.neuerCode, vote };
}
const T = 20 * DAY;

describe('Neuer Anmeldecode über den Stammtisch', () => {
  it('braucht mehr als die Hälfte der Stimmberechtigten, mindestens zwei', () => {
    expect([1, 2, 3, 4, 5, 6].map(codeVotes)).toEqual([2, 2, 2, 3, 3, 4]);
  });

  it('gibt nach Zustimmung und Wartezeit genau dem anfragenden Gerät einen neuen Code, der alte gilt nicht mehr', async () => {
    const { l, n, g, acc, vote, sql } = await setup(3);
    await l.friends.addDevice(acc[0]!.id, 'altes-handy');
    const p = await n.request(' till ', g.code.toLowerCase(), T);
    vote(1, p.number, T);
    expect(await n.status(p.ticket, T + 4 * DAY)).toMatchObject({ state: 'offen', votes: 1, needed: 2, ready: false });
    await expect(n.claim(p.ticket, T + 4 * DAY)).rejects.toMatchObject({ status: 409 });
    vote(2, p.number, T + DAY);
    expect(await n.status(p.ticket, T + 3 * DAY - 1)).toMatchObject({ votes: 2, ready: false, readyAt: T + 3 * DAY });
    await expect(n.claim(p.ticket, T + 3 * DAY - 1)).rejects.toMatchObject({ status: 409 });
    expect(await n.status(p.ticket, T + 3 * DAY)).toMatchObject({ ready: true });
    await expect(n.claim('FALSCH', T + 3 * DAY)).rejects.toMatchObject({ status: 409 });

    const a = await n.claim(p.ticket, T + 3 * DAY);
    expect(a).toMatchObject({ id: acc[0]!.id, name: 'Till' });
    expect(a.secret).toMatch(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
    expect(await l.find(a.secret)).toEqual({ id: acc[0]!.id, name: 'Till' });
    expect(await l.find(acc[0]!.secret)).toBeNull();
    // Ging die Antwort verloren, kommt derselbe Code noch einmal, aber nicht ewig.
    expect(await n.claim(p.ticket, T + 3 * DAY + 1000)).toEqual(a);
    await expect(n.claim(p.ticket, T + 5 * DAY)).rejects.toMatchObject({ status: 409 });
    expect(sql.exec('SELECT * FROM invite_devices').toArray()).toEqual([]);
    // Weder Code noch Abholschein stehen lesbar in der Datenbank.
    const all = JSON.stringify(['accounts', 'code_anfragen', 'code_stimmen'].map((t) => sql.exec(`SELECT * FROM ${t}`).toArray()));
    for (const s of [p.ticket, a.secret, a.secret.replaceAll('-', '')]) expect(all).not.toContain(s);
  });

  it('warnt angemeldete Geräte; wer dort ablehnt, beendet alles und sperrt 30 Tage', async () => {
    const { l, n, g, acc, sent, vote } = await setup(3);
    await l.friends.addDevice(acc[0]!.id, 'handy');
    const p = await n.request('Till', g.code, T);
    vote(1, p.number, T);
    vote(2, p.number, T);
    expect(sent).toMatchObject([{ id: 'nr-handy', note: { title: 'Neuer Anmeldecode angefragt' }, ttl: 3 * 24 * 3600 }]);
    expect(n.warning(acc[0]!.id, T)).toEqual({ t: T, group: 'Donnerstag' });
    expect(n.warning(acc[1]!.id, T)).toBeNull();
    n.decline(acc[0]!.id, T + 2 * DAY);
    expect(n.warning(acc[0]!.id, T + 2 * DAY)).toBeNull();
    expect((await n.status(p.ticket, T + 4 * DAY)).state).toBe('abgelehnt');
    await expect(n.claim(p.ticket, T + 4 * DAY)).rejects.toMatchObject({ status: 409 });
    expect(() => vote(1, p.number, T + 4 * DAY)).toThrow(/nicht mehr/);
    await expect(n.request('Till', g.code, T + 31 * DAY)).rejects.toThrow(/abgelehnt/);
    await n.request('Till', g.code, T + 33 * DAY);
    expect(await l.find(acc[0]!.secret)).not.toBeNull();
  });

  it('zählt nur Stimmen mit der richtigen Kennzahl, von anderen Mitgliedern, die lange genug dabei sind', async () => {
    const { l, n, g, acc, vote } = await setup(4);
    const neu = await l.createAccount('Neu');
    l.joinGroup(neu.id, g.code, T - 6 * DAY);
    const p = await n.request('Till', g.code, T);
    const cheat = await n.request('Till', g.code, T);
    expect(cheat.number).not.toBe(p.number);
    const wrong = ['1000', '1001', '1002'].find((x) => x !== p.number && x !== cheat.number)!;
    expect(() => vote(1, wrong, T)).toThrow(/Kennzahl/);
    expect(() => vote(0, p.number, T)).toThrow(/eigenes Konto/);
    expect(() => n.vote(neu.id, g.id, acc[0]!.id, true, p.number, T + 3 * DAY)).toThrow(/7 Tage/);
    expect(n.lost(neu.id, g.id, acc[0]!.id, T)).toMatchObject({ may: false });
    // Eine Stimme gilt nur für eine der beiden Anfragen und nur einmal.
    vote(1, cheat.number, T);
    vote(1, p.number, T);
    vote(1, p.number, T);
    expect((await n.status(p.ticket, T)).votes).toBe(1);
    expect((await n.status(cheat.ticket, T)).votes).toBe(0);
    expect(n.lost(acc[2]!.id, g.id, acc[0]!.id, T)).toEqual({ votes: [acc[1]!.id], needed: 2, may: true });
    // Wer den Stammtisch verlässt, zählt nicht mehr.
    l.leaveGroup(acc[1]!.id, g.id);
    expect((await n.status(p.ticket, T)).votes).toBe(0);
    // Wird die eine abgeholt, ist die andere erledigt.
    vote(2, p.number, T);
    vote(3, p.number, T);
    await n.claim(p.ticket, T + 3 * DAY);
    expect((await n.status(cheat.ticket, T + 3 * DAY)).state).toBe('vorbei');
  });

  it('geht nicht im kleinen oder neuen Stammtisch, nicht mit falschen Angaben und höchstens dreimal in 14 Tagen', async () => {
    const two = await setup(2);
    await expect(two.n.request('Till', two.g.code, T)).rejects.toThrow(/mindestens zwei andere/);
    const { l, n, g } = await setup(3);
    await expect(n.request('Till', g.code, 6 * DAY)).rejects.toThrow(/7 Tagen/);
    // Auch das Konto selbst muss lange genug dabei sein: Sonst ließe es sich in eine fremde Gruppe locken.
    const neu = await l.createAccount('Neu');
    l.joinGroup(neu.id, g.code, T - DAY);
    await expect(n.request('Neu', g.code, T)).rejects.toMatchObject({ status: 409 });
    for (const [name, code] of [['Till', 'XXXXXX'], ['Niemand', g.code]]) await expect(n.request(name, code, T)).rejects.toMatchObject({ status: 404 });
    const first = await n.request('Till', g.code, T);
    await n.withdraw(first.ticket, T);
    expect((await n.status(first.ticket, T)).state).toBe('vorbei');
    await n.request('Till', g.code, T);
    await n.request('Till', g.code, T);
    await expect(n.request('Till', g.code, T + 13 * DAY)).rejects.toMatchObject({ status: 429 });
    await n.request('Till', g.code, T + 14 * DAY);
  });

  it('läuft nach 14 Tagen ab und verschwindet mit dem Konto oder der Gruppe', async () => {
    const { l, n, g, acc, vote, sql } = await setup(3);
    const p = await n.request('Till', g.code, T);
    [1, 2].forEach((i) => vote(i, p.number, T));
    expect((await n.status(p.ticket, T + 14 * DAY)).state).toBe('vorbei');
    await expect(n.claim(p.ticket, T + 14 * DAY)).rejects.toMatchObject({ status: 409 });
    l.deleteAccount(acc[0]!.id);
    for (const t of ['code_anfragen', 'code_stimmen']) expect(sql.exec(`SELECT * FROM ${t}`).toArray()).toEqual([]);
  });

  it('läuft über die Anfragen an den Server', async () => {
    const { l, g, acc } = await setup(3);
    const ask = <R,>(i: number, op: string, body: Record<string, unknown> = {}) => l.handle(op, { secret: acc[i]!.secret, group: g.id, ...body }) as Promise<R>;
    const p = (await l.handle('code-anfragen', { name: 'Till', code: g.code })) as { ticket: string; number: string };
    const voting = (i: number) => l.tables.list(acc[i]!.id).tables[0]!.voting;
    expect([0, 1, 2].map(voting)).toEqual([false, true, true]);
    const list = await ask<MemberList>(1, 'mitglied-code', { member: acc[0]!.id, number: p.number });
    expect(list.members.filter((m) => m.lost)).toMatchObject([{ name: 'Till', lost: { votes: [acc[1]!.id], needed: 2, may: true } }]);
    const tillIn = (r: MemberList) => r.members.find((m) => m.id === acc[0]!.id)!;
    expect(JSON.stringify(list)).not.toContain(p.number);
    expect([1, 2].map(voting)).toEqual([false, true]);
    expect(tillIn(await ask<MemberList>(1, 'mitglied-code', { member: acc[0]!.id, vote: false })).lost!.votes).toEqual([]);
    const fremd = await l.createAccount('Fremd');
    await expect(l.handle('mitglied-code', { secret: fremd.secret, group: g.id, member: acc[0]!.id, number: p.number })).rejects.toMatchObject({ status: 403 });
    expect(await ask(0, 'einladungen')).toMatchObject({ invites: [], newCode: { group: 'Donnerstag' } });
    // Ablehnen kann nur das Konto selbst.
    await ask(1, 'code-ablehnen');
    expect(await l.handle('code-stand', { ticket: p.ticket })).toMatchObject({ state: 'offen' });
    await ask(0, 'code-ablehnen');
    expect(await l.handle('code-stand', { ticket: p.ticket })).toMatchObject({ state: 'abgelehnt' });
  });
});

describe('Gerät ohne Code', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    document.body.innerHTML = '';
  });
  const pending = { server: 'http://dk.test', name: 'Till', ticket: 'SCHEIN', number: '4821' };
  const show = async (ui: React.ReactNode, answers: Record<string, unknown>) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('fetch', async (url: string) => Response.json(answers[String(url).split('/liga/')[1]!] ?? {}));
    const box = document.body.appendChild(document.createElement('div'));
    await act(async () => createRoot(box).render(ui));
    const press = (name: string) => act(async () => [...box.querySelectorAll('button')].find((b) => b.textContent === name)!.click());
    return { box, press };
  };

  it('holt den freigegebenen Code ab, zeigt ihn und ist angemeldet', async () => {
    localStorage.setItem('doppelkopf.neuer-code.v1', JSON.stringify(pending));
    const onDone = vi.fn();
    const { box, press } = await show(<AccountSetup serverUrl="http://dk.test" suggestedName="" onDone={onDone} />, {
      'code-stand': { state: 'offen', votes: 2, needed: 2, readyAt: 1, ready: true },
      'code-holen': { id: 'K1', name: 'Till', secret: 'ABCD-EFGH-JKLM-NPQR' },
    });
    await press('Neuen Code holen');
    expect(box.textContent).toContain('ABCD-EFGH-JKLM-NPQR');
    expect(box.textContent).toContain('Dein alter Code gilt nicht mehr');
    expect(loadAccount()).toMatchObject({ id: 'K1', secret: 'ABCD-EFGH-JKLM-NPQR' });
    expect(localStorage.getItem('doppelkopf.neuer-code.v1')).toBeNull();
    await act(async () => document.querySelector<HTMLInputElement>('input[type=checkbox]')!.click());
    await press('Weiter');
    expect(onDone).toHaveBeenCalledOnce();
  });

  it('sagt, wenn abgelehnt wurde', async () => {
    const onGone = vi.fn();
    const { box, press } = await show(<CodePending pending={pending} onDone={vi.fn()} onGone={onGone} />, { 'code-stand': { state: 'abgelehnt', votes: 0, needed: 0, readyAt: 0, ready: false } });
    expect(box.textContent).toContain('wurde abgelehnt');
    expect(box.textContent).not.toContain('Neuen Code holen');
    await press('Verstanden');
    expect(onGone).toHaveBeenCalledOnce();
  });
});
