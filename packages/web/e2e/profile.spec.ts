import { type Browser, type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Spielerprofil: drei Ansichten, Bearbeiten, Profil eines Freundes. Der Testserver kennt Konten. */
const serverUrl = 'http://127.0.0.1:8799';

const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
};

const PTS = [2, -1, 3, 1, -2, 4, -1, 2, 2, -3, 1, 5, -2, 1, 3, -1, 2, -4, 3, 4];
const games = PTS.map((p, i) => ({ s: i * 300, r: 1, k: 'normal', pts: [p, p, -p, -p], re: [0, 1], win: p > 0 ? 're' : 'kontra', ...(i % 4 === 0 ? { ann: [[0, 0]] } : {}) }));
const year = [{ id: 'alt', t: '2026-12-01T18:00:00Z', names: ['Du', 'A', 'B', 'C'], me: 0, bots: [null, 'mittel', 'mittel', 'mittel'], rounds: 5, games, done: true }];
const mau = [1, 0, 1].map((erster, i) => ({ id: `m${i}`, t: `2026-12-0${i + 2}T18:00:00Z`, online: false, keys: ['Du', 'Computer (mittel)'], games: 5, results: ['12', '40'], done: true, tally: [{ partien: 1, erster, spiele: 5, siege: 2 + erster, minus: 60, maxMinus: 31, vergessen: 1 }, { spiele: 5 }] }));
const got = { 'treibjagd:0': 1, 'treibjagd:1': 1, 'treibjagd:2': 1, 'treibjagd:3': 1, 'treibjagd:4': 1, 'jaeger:0': 1, 'jaeger:1': 1, 'jaeger:2': 1, 'phoenix:0': 1, 'phoenix:1': 1, 'phoenix:2': 1, 'lauf:0': 1, 'schwein:0': 1, 'eiskalt:0': 1, 'hellseher:0': 1, 'fuchssammler:0': 1, 'fuchssammler:1': 1 };
const erfolge = { owner: null, dev: 'geraet1', data: { counts: { geraet1: { runden: 88, fuechse: 44 } }, best: { serie: 6, fuechse: 7, phoenix: 21 }, sets: {}, got }, parties: {}, unseen: [] };
const STORAGE = { 'doppelkopf.year.v1': JSON.stringify(year), 'maumau.archive.v1': JSON.stringify(mau), 'doppelkopf.erfolge.v1': JSON.stringify(erfolge) };

const openProfile = async (p: Page) => {
  await p.getByLabel('Menü und Einstellungen').click();
  await p.getByRole('button', { name: 'Mein Profil' }).click();
  await p.getByRole('button', { name: 'Profil ansehen' }).click();
  return p.getByRole('dialog', { name: 'Mein Profil' });
};
const fits = async (p: Page) => expect(await p.locator('.dialog').evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);

test('Eigenes Profil in drei Ansichten, mit Wappen und Top-Erfolgen', async ({ page }) => {
  await freshStart(page, {}, STORAGE);
  const dlg = await openProfile(page);
  await expect(dlg.getByRole('region', { name: 'Spielerpass' })).toContainText('35');
  await expect(dlg.getByRole('button', { name: /^Doppelkopf 20 Runden/ })).toHaveAttribute('aria-expanded', 'true');
  await dlg.getByRole('button', { name: /^Mau-Mau 15 Spiele/ }).click();
  await expect(dlg.getByText('2 von 3')).toBeVisible();
  await fits(page);
  await shot(page, 'pass');

  await dlg.getByRole('button', { name: 'Bearbeiten' }).click();
  const edit = page.getByRole('dialog', { name: 'Profil bearbeiten' });
  await edit.getByRole('group', { name: 'Wappen' }).getByRole('button', { name: 'Phönix' }).click();
  await edit.getByRole('button', { name: /^Vitrine/ }).click();
  await fits(page);
  await shot(page, 'bearbeiten');
  await edit.getByRole('button', { name: 'Fertig' }).click();
  await expect(dlg.getByText('Phönix · Selten')).toBeVisible();
  await dlg.getByRole('button', { name: 'Jäger' }).click();
  await expect(dlg.getByText('Jäger · Episch')).toBeVisible();
  await expect(dlg.getByRole('region', { name: 'Fast geschafft' })).toContainText('44 von 50');
  await fits(page);
  await shot(page, 'vitrine');

  await dlg.getByRole('button', { name: 'Bearbeiten' }).click();
  await edit.getByRole('button', { name: /^Spielzettel/ }).click();
  await edit.getByRole('button', { name: 'Fertig' }).click();
  await expect(dlg.getByRole('img', { name: /^Letzte 20 Runden: zusammen \+19 Punkte/ })).toBeVisible();
  await fits(page);
  await shot(page, 'zettel');
  await dlg.getByRole('button', { name: 'Mau-Mau' }).click();
  await expect(dlg.getByText('der Spiele gewonnen')).toBeVisible();

  // Die Wahl bleibt nach dem Neuladen, und von hier geht es zur ganzen Sammlung.
  await page.reload();
  await openProfile(page);
  await expect(dlg.locator('.pf-zettel')).toBeVisible();
  await dlg.getByRole('button', { name: 'Alle Erfolge' }).click();
  await expect(page.getByRole('dialog', { name: 'Erfolge' })).toBeVisible();
});

test('Eigenes Männchen: Farbe, Karte und Tier wählen, im Profil und nach dem Neuladen zu sehen', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await freshStart(page, {}, STORAGE);
  const dlg = await openProfile(page);
  await dlg.getByRole('button', { name: 'Bearbeiten' }).click();
  const pick = page.getByRole('region', { name: 'Männchen' });
  await pick.getByRole('button', { name: 'Lila' }).click();
  await pick.getByLabel('Eigene Farbe').fill('#12ab9f');
  await expect(pick.getByRole('button', { name: 'Lila' })).toHaveAttribute('aria-pressed', 'false');
  await pick.getByRole('button', { name: 'Comic' }).click();
  await expect(pick.getByRole('button', { name: 'Immer wie Letzter' })).toBeVisible();
  await fits(page);
  await shot(page, 'maennchen-standard');
  await pick.getByRole('button', { name: 'Karte' }).click();
  await expect(pick.getByRole('group', { name: 'Pose auf dem Treppchen' }).getByRole('button')).toHaveCount(5);
  await pick.getByRole('button', { name: 'Immer wie Sieger' }).click();
  await shot(page, 'maennchen-karte');
  await pick.getByRole('button', { name: 'Tier' }).click();
  await pick.getByRole('button', { name: 'Waschbär' }).click();
  await fits(page);
  await shot(page, 'maennchen-tier');
  await page.getByRole('button', { name: 'Fertig' }).click();
  await expect(dlg.getByRole('img', { name: 'Männchen: Waschbär' })).toBeVisible();
  await fits(page);
  await shot(page, 'maennchen-pass');
  await page.reload();
  await openProfile(page);
  await expect(dlg.getByRole('img', { name: 'Männchen: Waschbär' })).toBeVisible();
  expect(errors).toEqual([]);
});

/** `account` false: Das Konto legt der Test selbst in der App an. */
async function player(browser: Browser, name: string, storage: Record<string, string> = {}, withAccount = true) {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = test.info().project.use;
  const page = await (await browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch })).newPage();
  const account = withAccount ? await (await page.request.post(`${serverUrl}/liga/konto-neu`, { data: { name } })).json() : null;
  await freshStart(page, {}, { ...storage, 'doppelkopf.online.v1': JSON.stringify({ name, way: 'server', serverUrl }), ...(account ? { 'doppelkopf.account.v1': JSON.stringify({ server: serverUrl, ...account }) } : {}) }, serverUrl);
  return { page, account: account as { id: string; secret: string } };
}

test('Beim Anlegen des Kontos freigegebenes Profil eines Freundes ansehen, bis er es verbirgt', async ({ browser }) => {
  test.setTimeout(90_000);
  const tag = Math.random().toString(36).slice(2, 8);
  const till = await player(browser, `Till ${tag}`, STORAGE, false);
  const anna = await player(browser, `Anna ${tag}`, { 'maumau.archive.v1': JSON.stringify(mau.slice(0, 1)) });
  const post = (p: typeof till, op: string, data: object) => p.page.request.post(`${serverUrl}/liga/${op}`, { data: { secret: p.account.secret, ...data } });
  const table = (await (await post(anna, 'gruppe-neu', { name: `Runde ${tag}` })).json()) as { code: string };
  // Till legt sein Konto in der App an und wählt dabei, wer sein Profil sieht.
  await till.page.getByLabel('Menü und Einstellungen').click();
  await till.page.getByRole('button', { name: 'Mit anderen spielen' }).click();
  await till.page.getByRole('button', { name: 'Stammtische' }).click();
  await till.page.getByLabel('Name für das Konto').fill(`Till ${tag}`);
  const audience = till.page.getByRole('group', { name: 'Wer sieht mein Profil?' });
  await expect(audience.getByRole('button', { name: /^Nur ich/ })).toHaveAttribute('aria-pressed', 'true');
  await audience.getByRole('button', { name: /^Freunde und Gruppen/ }).click();
  await till.page.getByRole('group', { name: 'Wappen' }).getByRole('button', { name: 'Phönix' }).click();
  await fits(till.page);
  await shot(till.page, 'konto');
  await till.page.getByRole('button', { name: 'Konto anlegen' }).click();
  const code = till.page.getByRole('group', { name: 'Sichere deinen Anmeldecode' });
  await expect(code).toBeFocused();
  // Den Erfolg fürs Konto gibt es sofort.
  await expect(till.page.locator('.ek-toast')).toContainText('Gestatten!');
  const secret = await till.page.evaluate(() => JSON.parse(localStorage.getItem('doppelkopf.account.v1')!).secret as string);
  await expect(code.locator('code')).toHaveText(secret);
  await expect(code.getByRole('button', { name: 'Teilen' })).toBeVisible();
  await fits(till.page);
  await shot(till.page, 'konto-code');
  await expect(code.getByRole('button', { name: 'Weiter' })).toBeDisabled();
  await code.getByLabel('Ich habe den Code gesichert').check();
  await code.getByRole('button', { name: 'Weiter' }).click();
  const more = till.page.getByRole('group', { name: 'Noch etwas einrichten?' });
  await expect(more.getByLabel('Dieselben Einstellungen auf allen Geräten')).toBeChecked();
  await more.getByLabel('Einladungscode').fill('ZZZZZZ');
  await more.getByRole('button', { name: 'Beitreten' }).click();
  await expect(more.getByRole('alert')).toBeVisible();
  await more.getByLabel('Einladungscode').fill(table.code);
  await more.getByRole('button', { name: 'Beitreten' }).click();
  await expect(more.getByRole('status')).toHaveText(`Du bist jetzt im Stammtisch „Runde ${tag}“.`);
  await fits(till.page);
  await shot(till.page, 'konto-mehr');
  await more.getByRole('button', { name: 'Einrichtung abschließen' }).click();
  await expect(till.page.getByRole('button', { name: `Runde ${tag}: Hineingehen` })).toBeVisible();
  await till.page.getByRole('button', { name: 'Schließen' }).click();
  const own = await openProfile(till.page);
  till.account = await till.page.evaluate(() => JSON.parse(localStorage.getItem('doppelkopf.account.v1')!));
  await post(till, 'freund-anfragen', { name: `Anna ${tag}` });
  await post(anna, 'freund-antwort', { id: till.account.id, yes: true });

  await expect(own.getByText('Sichtbar für: Freunde und Gruppen')).toBeVisible();

  const dlg = await openProfile(anna.page);
  await dlg.getByRole('button', { name: `Till ${tag}` }).click();
  const his = anna.page.getByRole('dialog', { name: `Profil von Till ${tag}` });
  await expect(his.getByRole('region', { name: 'Spielerpass' })).toContainText('Phönix');
  await expect(his.getByRole('row', { name: /^Spiele insgesamt 35 5$/ })).toBeVisible();
  await expect(his.getByText('Eine versteckte Karte')).toBeVisible();
  await fits(anna.page);
  await his.getByRole('row', { name: /^Spiele insgesamt/ }).scrollIntoViewIfNeeded();
  await shot(anna.page, 'freund');
  await his.getByRole('button', { name: 'Zurück' }).click();

  await own.getByRole('button', { name: 'Bearbeiten' }).click();
  await till.page.getByRole('button', { name: /^Nur ich/ }).click();
  await shot(till.page, 'sichtbarkeit');
  await till.page.getByRole('button', { name: 'Fertig' }).click();
  await expect(own.getByText('Sichtbar für: Nur ich')).toBeVisible();
  await expect.poll(async () => (await post(anna, 'profil-von', { id: till.account.id })).status()).toBe(403);
  await dlg.getByRole('button', { name: `Till ${tag}` }).click();
  await expect(his.getByRole('alert')).toHaveText('Dieses Profil kannst du nicht ansehen.');
  for (const p of [till, anna]) await p.page.context().close();
});
