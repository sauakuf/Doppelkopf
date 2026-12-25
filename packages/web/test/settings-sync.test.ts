// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { League } from '../../../server/league';
import { openSqlite } from '../../../server/sqlite-node';
import { saveAccount } from '../src/account';
import { skatPrefsStore } from '../src/games/skat/skat-prefs';
import { lookStore } from '../src/look';
import { prefsStore } from '../src/prefs';
import { addRuleSet, changeRuleSet, removeRuleSet, ruleSetStore } from '../src/rule-sets';
import { setSyncOptions, syncOptions, syncSettings } from '../src/settings-sync';

const SERVER = 'https://spiel.example';
let league: League;
let online = true;
let requests: Record<string, unknown>[];
let during: (() => void) | null = null;
beforeEach(() => {
  localStorage.clear();
  league = new League(openSqlite());
  online = true;
  requests = [];
  during = null;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (!online) throw new Error('offline');
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    if (url.endsWith('/einstellungen')) requests.push(body.changes as Record<string, unknown>);
    during?.();
    return league.respond(new Request(url, { method: 'POST', body: String(init.body) }), url.split('/').pop()!);
  });
});
afterEach(() => vi.unstubAllGlobals());

/** Jedes Gerät hat seinen eigenen Speicher. */
const devices: Record<string, [string, string][]> = {};
let here = '';
function on(name: string) {
  if (here) devices[here] = Object.entries({ ...localStorage });
  localStorage.clear();
  for (const [k, v] of devices[name] ?? []) localStorage.setItem(k, v);
  here = name;
}
async function account(name: string) {
  const a = await league.createAccount(name);
  return () => {
    localStorage.setItem('doppelkopf.beta.v1', JSON.stringify({ server: SERVER, key: '' }));
    saveAccount({ server: SERVER, id: a.id, name: a.name, secret: a.secret });
  };
}
beforeEach(() => {
  for (const k of Object.keys(devices)) delete devices[k];
  here = '';
});
const set = (p: Partial<ReturnType<typeof prefsStore.get>>) => prefsStore.set({ ...prefsStore.get(), ...p });

describe('Einstellungen über das Spielerkonto', () => {
  it('Änderungen kommen auf dem anderen Gerät an, je Einstellung gilt die letzte', async () => {
    const till = await account('Till');
    on('handy');
    till();
    set({ theme: 'filz' });
    lookStore.set({ schafkopf: { deck: 'deutsch' } });
    await syncSettings();
    on('laptop');
    till();
    set({ confirmPlay: true });
    await syncSettings();
    expect(prefsStore.get()).toMatchObject({ theme: 'filz', confirmPlay: true });
    expect(lookStore.get()).toEqual({ schafkopf: { deck: 'deutsch' } });
    set({ theme: 'nuss' });
    lookStore.set({});
    await syncSettings();
    on('handy');
    skatPrefsStore.set({ ...skatPrefsStore.get(), tempo: 'schnell' });
    await syncSettings();
    expect(prefsStore.get()).toMatchObject({ theme: 'nuss', confirmPlay: true });
    expect(lookStore.get()).toEqual({});
    on('laptop');
    await syncSettings();
    expect(skatPrefsStore.get().tempo).toBe('schnell');
    // Zurück auf den Standard ist auch eine Änderung.
    set({ theme: 'leinen' });
    await syncSettings();
    on('handy');
    await syncSettings();
    expect(prefsStore.get().theme).toBe('leinen');
  });

  it('beim ersten Anmelden gilt bei Widerspruch der Stand des Kontos', async () => {
    const till = await account('Till');
    on('handy');
    till();
    set({ theme: 'filz' });
    await syncSettings();
    on('laptop');
    till();
    set({ theme: 'rose' });
    await syncSettings();
    expect(prefsStore.get().theme).toBe('filz');
  });

  it('Größen und Stimme bleiben je Gerät, Größen auf Wunsch nicht', async () => {
    const till = await account('Till');
    on('laptop');
    till();
    set({ textScale: 150, speechVoice: 'Anna' });
    lookStore.set({ skat: { cardSize: 'gross', theme: 'filz' } });
    await syncSettings();
    on('handy');
    till();
    await syncSettings();
    expect(prefsStore.get()).toMatchObject({ textScale: 100, speechVoice: '' });
    expect(lookStore.get()).toEqual({ skat: { theme: 'filz' } });
    on('laptop');
    setSyncOptions({ sizes: true });
    await syncSettings();
    on('handy');
    setSyncOptions({ sizes: true });
    await syncSettings();
    expect(prefsStore.get()).toMatchObject({ textScale: 150, speechVoice: '' });
    expect(lookStore.get().skat).toEqual({ cardSize: 'gross', theme: 'filz' });
  });

  it('ohne Verbindung geändert: kommt beim nächsten Mal an; ohne Änderung wird nichts geschrieben', async () => {
    const till = await account('Till');
    on('handy');
    till();
    await syncSettings();
    online = false;
    set({ theme: 'sand' });
    await syncSettings();
    online = true;
    await syncSettings();
    expect(requests.at(-1)).toEqual({ 'prefs.theme': 'sand' });
    await syncSettings();
    expect(requests.at(-1)).toEqual({});
  });

  it('während der Anfrage geändert: bleibt stehen und geht danach mit', async () => {
    const till = await account('Till');
    on('handy');
    till();
    await syncSettings();
    set({ theme: 'sand' });
    during = () => {
      during = null;
      set({ theme: 'rose' });
    };
    await syncSettings();
    expect(prefsStore.get().theme).toBe('rose');
    await syncSettings();
    expect(requests.at(-1)).toEqual({ 'prefs.theme': 'rose' });
  });

  it('einen Wert aus einer neueren Version setzt eine alte nicht zurück', async () => {
    const till = await account('Till');
    on('handy');
    till();
    const { id } = JSON.parse(localStorage.getItem('doppelkopf.account.v1')!) as { id: string };
    const settings = (league as unknown as { settings: { sync: (a: string, c: unknown) => { data: Record<string, unknown> } } }).settings;
    settings.sync(id, { 'prefs.theme': 'marmor' });
    await syncSettings();
    expect(prefsStore.get().theme).toBe('leinen');
    await syncSettings();
    expect(settings.sync(id, {}).data['prefs.theme']).toBe('marmor');
  });

  const sets = (game: 'doppelkopf' | 'skat' = 'skat') => ruleSetStore(game).get().map((x) => `${x.n} ${x.name}`);

  it('eigene Regelsets: beide Geräte legen eines an, umbenennen und löschen kommen überall an', async () => {
    const till = await account('Till');
    on('handy');
    till();
    addRuleSet('skat', 'Kneipe Müller', { ramsch: true });
    addRuleSet('doppelkopf', 'Freitag', { bock: true });
    await syncSettings();
    on('laptop');
    // Vor dem ersten Anmelden angelegt, mit derselben Nummer: Es geht nichts verloren.
    const mine = addRuleSet('skat', 'Turnier', { ramsch: false });
    till();
    await syncSettings();
    expect(sets().map((x) => x.slice(2)).sort()).toEqual(['Kneipe Müller', 'Turnier']);
    expect(ruleSetStore('skat').get().map((x) => x.n)).toEqual([1, 2]);
    expect(sets('doppelkopf')).toEqual(['1 Freitag']);
    changeRuleSet('skat', mine.id, { name: 'Verein' });
    removeRuleSet('doppelkopf', ruleSetStore('doppelkopf').get()[0]!.id);
    await syncSettings();
    const laptop = sets();
    on('handy');
    await syncSettings();
    expect(sets()).toEqual(laptop);
    expect(sets('doppelkopf')).toEqual([]);
    // Und es bleibt dabei: nichts kommt zurück, nichts wird noch einmal geschickt.
    await syncSettings();
    expect(requests.at(-1)).toEqual({});
    on('laptop');
    await syncSettings();
    expect(sets()).toEqual(laptop);
    expect(sets('doppelkopf')).toEqual([]);
  });

  it('eigene Regelsets: ohne Verbindung und während der Anfrage gelöscht bleiben sie gelöscht', async () => {
    const till = await account('Till');
    on('handy');
    till();
    const a = addRuleSet('skat', 'A', { ramsch: true });
    const b = addRuleSet('skat', 'B', { ramsch: false });
    await syncSettings();
    online = false;
    removeRuleSet('skat', a.id);
    await syncSettings();
    online = true;
    await syncSettings();
    expect(sets()).toEqual(['2 B']);
    during = () => {
      during = null;
      removeRuleSet('skat', b.id);
    };
    await syncSettings();
    expect(sets()).toEqual([]);
    await syncSettings();
    on('laptop');
    till();
    await syncSettings();
    expect(sets()).toEqual([]);
  });

  it('ausgeschaltet bleibt das Gerät für sich', async () => {
    const till = await account('Till');
    on('handy');
    till();
    setSyncOptions({ off: true });
    set({ theme: 'filz' });
    await syncSettings();
    expect(requests).toEqual([]);
    expect(syncOptions().off).toBe(true);
  });

  it('mit dem Konto verschwinden auch seine Einstellungen', async () => {
    const db = openSqlite();
    const l = new League(db);
    const [till, anna] = [await l.createAccount('Till'), await l.createAccount('Anna')];
    for (const a of [till, anna]) await l.handle('einstellungen', { secret: a.secret, changes: { 'prefs.theme': 'filz' } });
    await l.handle('konto-loeschen', { secret: till.secret });
    expect(db.exec('SELECT account FROM settings').toArray().map((r) => r.account)).toEqual([anna.id]);
  });

  it('der Server nimmt nur ordentliche Einstellungen und nicht beliebig viel', async () => {
    const { secret } = await league.createAccount('Till');
    await expect(league.handle('einstellungen', { secret, changes: { '__proto__ x': 1 } })).rejects.toMatchObject({ status: 400 });
    await expect(league.handle('einstellungen', { secret, changes: { 'prefs.x': 'x'.repeat(120_000) } })).rejects.toMatchObject({ status: 413 });
    await expect(league.handle('einstellungen', { secret: 'FALSCH123456' })).rejects.toMatchObject({ status: 401 });
  });
});
