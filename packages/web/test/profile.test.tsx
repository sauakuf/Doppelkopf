// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { League } from '../../../server/league';
import { openSqlite } from '../../../server/sqlite-node';
import { saveAccount } from '../src/account';
import { Compare, ProfileBody, type ProfileData } from '../src/components/ProfileViews';
import { emptyData } from '../src/erfolge';
import { recordParty } from '../src/games/party-stats';
import { DEFAULT_LOOK, VIEWS, addStats, cleanStats, showcase, statsSince } from '../src/profile';
import { deviceStats, ownProfile, releaseProfile, setLook, startProfile, syncProfile } from '../src/profile-store';
import { putYearRounds } from '../src/year';

const SERVER = 'http://liga.test';
vi.mock('../src/error-report', async (load) => ({ ...(await load<object>()), serverBase: () => SERVER }));

const MIN = 60_000;
const skat = (spiele: number) => ({ skat: { tally: { spiele, allein: spiele, alleinPlus: 1 }, form: [[spiele, 18]] } });

async function setup() {
  const l = new League(openSqlite());
  const [till, anna, bert] = await Promise.all(['Till', 'Anna', 'Bert'].map((n) => l.createAccount(n)));
  return { l, till: till!, anna: anna!, bert: bert! };
}
const call = <T,>(l: League, a: { secret: string }, op: string, body: object = {}) => l.handle(op, { secret: a.secret, ...body }) as Promise<T>;
const befriend = (l: League, a: { id: string }, b: { id: string; name: string }) => {
  l.friends.request(a.id, b.name);
  l.friends.answer(b.id, a.id, true);
};

describe('Profil auf dem Server', () => {
  it('addiert Geräte, und ein neuer Stand ersetzt den alten desselben Geräts', async () => {
    const { l, till } = await setup();
    await call(l, till, 'profil', { dev: 'handy1', stats: skat(3) });
    await call(l, till, 'profil', { dev: 'handy1', stats: skat(5) });
    const own = await call<{ others: object; look: object }>(l, till, 'profil', { dev: 'laptop', stats: skat(10) });
    expect(own.others).toEqual(skat(5));
    expect(own.look).toEqual(DEFAULT_LOOK);
    expect(await call(l, till, 'profil-von', { id: till.id })).toMatchObject({ name: 'Till', stats: { skat: { tally: { spiele: 15, alleinPlus: 2 } } } });
    await expect(call(l, till, 'profil', { dev: '../x' })).rejects.toMatchObject({ status: 400 });
  });

  it('zeigt sich erst nach der Freigabe, dann Freunden und Gruppen, Fremden nicht', async () => {
    const { l, till, anna, bert } = await setup();
    for (const a of [till, anna, bert]) await call(l, a, 'profil', { dev: 'geraet', stats: skat(2) });
    befriend(l, till, anna);
    // Ohne Auswahl, also auch bei Konten von vor dem Profil: nur ich.
    expect(await call(l, anna, 'profil-liste')).toEqual({ friends: [], table: [] });
    await call(l, till, 'profil', { dev: 'geraet', stats: skat(2), look: { ...DEFAULT_LOOK, audience: 'freunde' } });
    const see = (a: typeof till) => call<object>(l, a, 'profil-von', { id: till.id });
    expect(await call(l, anna, 'profil-liste')).toEqual({ friends: [{ id: till.id, name: 'Till' }], table: [] });
    // Der Verlauf mit den Zeitpunkten und die Einstellung selbst gehen nicht heraus.
    const seen = JSON.stringify(await see(anna));
    expect(seen).not.toContain('form');
    expect(seen).not.toContain('audience');
    await expect(see(bert)).rejects.toMatchObject({ status: 403 });
    const g = l.createGroup(till.id, 'Runde');
    l.joinGroup(bert.id, g.code);
    expect(await see(bert)).toMatchObject({ name: 'Till' });
    await call(l, till, 'profil', { dev: 'geraet', stats: skat(2), look: { ...DEFAULT_LOOK, audience: 'ich' } });
    await expect(see(anna)).rejects.toMatchObject({ status: 403 });
    expect(await call(l, anna, 'profil-liste')).toEqual({ friends: [], table: [] });
  });

  it('„Alle an meinem Tisch“ gilt nur, solange beide dort sitzen', async () => {
    const { l, till, bert } = await setup();
    const profiles = (l as unknown as { profiles: import('../../../server/profiles').Profiles }).profiles;
    profiles.sync(till.id, 'geraet', skat(2), { audience: 'tisch' });
    profiles.sync(bert.id, 'geraet', skat(2), undefined);
    profiles.here(till.id, 'ABC234', 0);
    expect(() => profiles.show(bert.id, till.id, 1)).toThrow();
    profiles.here(bert.id, 'ABC234', 1);
    expect(profiles.show(bert.id, till.id, 2).name).toBe('Till');
    expect(profiles.list(bert.id, 2).table).toEqual([{ id: till.id, name: 'Till' }]);
    // Bert zeigt sein Profil nur Freunden.
    expect(profiles.list(till.id, 2).table).toEqual([]);
    expect(() => profiles.show(bert.id, till.id, 11 * MIN)).toThrow();
    profiles.here(till.id, null, 3);
    expect(() => profiles.show(bert.id, till.id, 4)).toThrow();
  });

  it('verrät versteckte Karten nur, wer sie selbst hat', async () => {
    const { l, till, anna } = await setup();
    befriend(l, till, anna);
    const data = { ...emptyData(), got: { 'eiskalt:0': 1, 'jaeger:0': 1 } };
    await call(l, till, 'erfolge', { data });
    await call(l, till, 'profil', { dev: 'geraet', stats: {}, look: { audience: 'freunde', emblem: 'eiskalt', cards: ['eiskalt', 'jaeger'] } });
    const see = () => call<object>(l, anna, 'profil-von', { id: till.id });
    expect(await see()).toMatchObject({ cards: [{ id: 'jaeger', tier: 0 }, { id: 'gestatten', tier: 0 }], secret: 1, look: { emblem: null, cards: ['jaeger'] } });
    expect(JSON.stringify(await see())).not.toContain('eiskalt');
    await call(l, anna, 'erfolge', { data: { ...emptyData(), got: { 'eiskalt:0': 1 } } });
    expect(await see()).toMatchObject({ secret: 0, look: { emblem: 'eiskalt' } });
  });
});

describe('Rechnen', () => {
  it('prüft fremde Daten, addiert und zieht einen früheren Stand ab', () => {
    expect(cleanStats({ skat: { tally: { spiele: 1, x: 'nein', '<b>': 2 }, form: [[1, 2], 'x', [1]] }, poker: { tally: { spiele: 1 } }, stiche: { tally: {} } })).toEqual({ skat: { tally: { spiele: 1 }, form: [[1, 2]] } });
    const a = cleanStats({ maumau: { tally: { spiele: 2, maxMinus: 30 }, form: [[5, 1]] } });
    const b = cleanStats({ maumau: { tally: { spiele: 5, maxMinus: 20 }, form: [[3, -1]] } });
    expect(addStats(a, b).maumau).toEqual({ tally: { spiele: 7, maxMinus: 30 }, form: [[3, -1], [5, 1]] });
    expect(statsSince(addStats(a, b), a, 4)).toEqual({ maumau: { tally: { spiele: 5 }, form: [[5, 1]] } });
    expect(statsSince(a, a, 9)).toEqual({});
  });

  it('nimmt die wertvollsten Karten, solange nichts gewählt ist', () => {
    const cards = [{ id: 'lauf', tier: 0 }, { id: 'jaeger', tier: 2 }, { id: 'phoenix', tier: 4 }];
    expect(showcase(cards, { emblem: null, cards: [] })).toEqual({ emblem: cards[2], cards: [cards[1], cards[0]] });
    expect(showcase(cards, { emblem: 'lauf', cards: ['weg', 'phoenix'] })).toEqual({ emblem: cards[0], cards: [cards[2]] });
    expect(showcase([], DEFAULT_LOOK)).toEqual({ emblem: null, cards: [] });
  });
});

describe('Profil auf dem Gerät', () => {
  beforeEach(() => localStorage.clear());
  const round = (id: string, t: string) => ({
    id, t, names: ['Till', 'A', 'B', 'C'], me: 0, bots: [null, 'mittel', 'mittel', 'mittel'], rounds: 1, done: true,
    games: [
      { s: 0, r: 1, k: 'normal' as const, pts: [2, 2, -2, -2], re: [0, 1], win: 're' as const, ann: [[0, 0]] as [number, number][] },
      { s: 60, r: 1, k: 'solo' as const, by: 0, pts: [-9, 3, 3, 3], re: [0], win: 'kontra' as const, ann: [[0, 1]] as [number, number][] },
      // Vom Computer vertreten: zählt nicht.
      { s: 90, r: 1, k: 'normal' as const, pts: [1, 1, -1, -1], re: [0, 1], win: 're' as const, bot: [0] },
      { s: 95, r: 1, k: 'kein' as const, pts: [null, null, null, null] },
    ],
  });

  it('zählt Doppelkopf aus dem Jahresrückblick und die anderen Spiele aus ihrer Statistik', () => {
    putYearRounds([round('x', '2026-12-01T18:00:00Z')]);
    recordParty('schwimmen', { id: 'p', keys: ['Du', 'Computer (mittel)'], games: 4, results: ['', ''], done: true, tally: [{ spiele: 4, partien: 1, erster: 1, plaetze: 1 }, { spiele: 4 }] }, false);
    const s = deviceStats();
    expect(s.doppelkopf!.tally).toEqual({ spiele: 2, siege: 1, entschieden: 2, punkte: -7, ansagen: 2, ansagenFalsch: 1, bekannt: 2, soli: 1, soliPlus: 0 });
    expect(s.doppelkopf!.form.map((p) => p[1])).toEqual([2, -9]);
    expect(s.schwimmen!.form.map((p) => p[1])).toEqual([1]);
    expect(Object.keys(s)).toEqual(['doppelkopf', 'schwimmen']);
  });

  it('gleicht mit dem Konto ab; ein zweites Konto am selben Gerät bekommt nichts vom ersten', async () => {
    const { l, till, anna } = await setup();
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => l.respond(new Request('http://x/', { method: 'POST', body: init.body as string }), url.split('/liga/')[1]!.split('?')[0]!));
    putYearRounds([round('x', '2026-12-01T18:00:00Z')]);
    setLook({ view: 'zettel' });
    const games = async (a: typeof till) => (await call<{ stats: { doppelkopf?: { tally: { spiele: number } } } }>(l, a, 'profil-von', { id: a.id })).stats.doppelkopf?.tally.spiele;
    saveAccount({ server: SERVER, ...till });
    expect(await syncProfile()).toBeNull();
    expect(await syncProfile()).toBeNull();
    expect(await games(till)).toBe(2);
    expect(await call(l, till, 'profil-von', { id: till.id })).toMatchObject({ look: { view: 'zettel' } });

    saveAccount({ server: SERVER, ...anna });
    await syncProfile();
    expect(await games(anna)).toBeUndefined();
    expect(ownProfile().look.view).toBe('pass');
    putYearRounds([round('y', '2099-12-01T18:00:00Z')]);
    await syncProfile();
    expect(await games(anna)).toBe(2);
    // Till ist zurück: Annas Spiele kommen nicht dazu, die eigenen bleiben.
    saveAccount({ server: SERVER, ...till });
    await syncProfile();
    expect(await games(till)).toBe(2);
    expect(addStats(...ownProfile().stats).doppelkopf!.tally.spiele).toBe(2);
    expect(ownProfile().look.view).toBe('zettel');
    // Neues Konto: Die Auswahl beim Anlegen kommt mit dem ersten Abgleich an.
    const neu = { server: SERVER, ...(await l.createAccount('Neu')) };
    startProfile(neu, { audience: 'freunde' });
    saveAccount(neu);
    await syncProfile();
    befriend(l, neu, anna);
    expect(await call(l, anna, 'profil-von', { id: neu.id })).toMatchObject({ name: 'Neu', stats: {} });
    saveAccount({ server: SERVER, ...till });
    await syncProfile();
    setLook({ audience: 'tisch' });
    // Konto gelöscht: Der Stand wartet auf ein neues, die Freigabe nicht.
    releaseProfile(till.id);
    saveAccount(null);
    expect(ownProfile().look).toMatchObject({ view: 'zettel', audience: 'ich' });
    vi.unstubAllGlobals();
  });

  it('zeigt alle Ansichten, auch ganz leer, und vergleicht nur gemeinsame Spiele', () => {
    const empty: ProfileData = { name: 'Neu', since: null, look: DEFAULT_LOOK, stats: {}, ranks: {}, cards: [], secret: 0 };
    const full: ProfileData = { ...empty, name: 'Voll', since: 0, stats: { doppelkopf: { tally: { spiele: 4, siege: 3, entschieden: 4, punkte: 5 } }, maumau: { tally: { spiele: 2, siege: 1 } } }, ranks: { doppelkopf: 130 }, cards: [{ id: 'jaeger', tier: 1 }] };
    for (const view of VIEWS) {
      expect(renderToStaticMarkup(<ProfileBody data={{ ...empty, look: { ...DEFAULT_LOOK, view } }} />)).toContain('Noch keine Spiele gezählt');
      const html = renderToStaticMarkup(<ProfileBody data={{ ...full, look: { ...DEFAULT_LOOK, view } }} />);
      expect(html).toContain('75 %');
      expect(html).toContain('Jäger');
      expect(html).not.toContain('NaN');
    }
    const compare = renderToStaticMarkup(<Compare d={full} mine={{ ...empty, stats: { doppelkopf: { tally: { spiele: 2, siege: 1, entschieden: 2 } } } }} />);
    expect(compare).toContain('Doppelkopf, gewonnen');
    expect(compare).toContain('<b>75 %</b>');
    expect(compare).not.toContain('Mau-Mau');
  });
});
