import { type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Einstellungen der Spiele neben Doppelkopf: Sie wirken sofort am Tisch, auch online. */
const serverUrl = 'http://127.0.0.1:8799';

/** Mit SHOTS=Ordner entstehen Bildschirmfotos (zum Anschauen, nicht Teil der Prüfung). */
const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
};

const openSettings = async (page: Page) => {
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Einstellungen', exact: true }).click();
  const dlg = page.getByRole('dialog', { name: 'Einstellungen' });
  await expect(dlg).toBeVisible();
  return dlg;
};
const close = async (page: Page) => {
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Einstellungen' })).toBeHidden();
};
const width = (page: Page, card: string) => page.locator(card).first().evaluate((e) => e.getBoundingClientRect().width);

const GAMES = [
  { id: 'schafkopf', storage: { 'schafkopf.rules.v1': '1' }, start: 'Mischen und geben', card: '.skat-hand button.card img' },
  { id: 'maumau', storage: { 'maumau.rules.v1': '1' }, start: 'Austeilen', card: '.mau-hand button.card img' },
  { id: 'romme', storage: { 'romme.rules.v1': '1' }, start: 'Austeilen', card: '.mau-hand button.card img' },
  { id: 'stiche', storage: { 'stiche.rules.v1': '1' }, start: 'Austeilen', card: '.skat-hand button.card img' },
  { id: 'schwimmen', storage: { 'schwimmen.rules.v1': '1', 'schwimmen.setup.v1': JSON.stringify({ seats: 3, rules: { dealerChoice: false } }) }, start: 'Austeilen', card: '.sw-row.mine button.card img' },
] as const;

for (const g of GAMES)
  test(`${g.id}: größere Karten und Farbzeichen wirken sofort, nichts ragt über den Rand`, async ({ page }) => {
    // Auf niedrigen Bildschirmen wachsen die Karten nicht: am PC ein hohes Fenster.
    if (test.info().project.name === 'desktop') await page.setViewportSize({ width: 1600, height: 1100 });
    await freshStart(page, {}, { ...g.storage, 'skat.prefs.v1': JSON.stringify({ tempo: 'ruhig' }), 'doppelkopf.game.v1': g.id });
    await page.getByRole('button', { name: g.start }).click();
    await expect(page.locator(g.card).first()).toBeVisible();
    const before = await width(page, g.card);
    const dlg = await openSettings(page);
    await shot(page, `${g.id}-einstellungen`);
    await dlg.getByRole('group', { name: 'Kartengröße' }).getByRole('button', { name: 'Sehr groß' }).click();
    await dlg.getByRole('button', { name: /^Barrierefreiheit/ }).click();
    await dlg.getByRole('checkbox', { name: /Farbzeichen/ }).check();
    await close(page);
    await expect.poll(() => width(page, g.card)).toBeGreaterThan(before * 1.15);
    await expect(page.locator('.card .mark').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await shot(page, `${g.id}-sehr-gross`);
  });

test('Bauernskat: mit Bestätigung hebt der erste Tipp die Karte nur an', async ({ page }) => {
  await freshStart(page, { confirmPlay: true }, { 'skat.tutorial.v1': '1', 'skat.prefs.v1': JSON.stringify({ tempo: 'schnell' }), 'doppelkopf.game.v1': 'bauernskat' });
  await page.getByRole('button', { name: 'Austeilen' }).click();
  const declare = page.locator('.declare-panel').getByRole('button', { name: 'Grand' });
  const playable = page.locator('.stacks.mine button.card.playable');
  await expect(declare.or(playable.first())).toBeVisible();
  if (await declare.isVisible()) await declare.click();
  await expect(playable.first()).toBeVisible();
  const name = (await playable.first().getAttribute('aria-label'))!;
  await playable.first().click();
  await expect(page.locator('.stacks.mine button.card.lifted')).toHaveCount(1);
  await shot(page, 'bauernskat-angehoben');
  await page.locator('.stacks.mine button.card.lifted').click();
  await expect(page.locator('.stacks.mine').getByRole('button', { name, exact: true })).toHaveCount(0);
});

test('online: Einstellungen im Zahnrad, das Blatt wechselt sofort und nur bei einem selbst', async ({ browser }) => {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL } = test.info().project.use;
  const open = async (name: string) => {
    const page = await (await browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL })).newPage();
    await freshStart(page, {}, { 'maumau.rules.v1': '1', 'skat.prefs.v1': JSON.stringify({ deck: 'franzoesisch', tempo: 'ruhig' }), 'doppelkopf.game.v1': 'maumau' });
    await page.getByRole('button', { name: 'Austeilen' }).click();
    await page.getByLabel('Menü und Einstellungen').click();
    await page.getByRole('button', { name: 'Mit anderen spielen' }).click();
    await page.getByRole('button', { name: 'Online spielen' }).click();
    const dlg = page.getByRole('dialog', { name: /online spielen/i });
    await dlg.getByLabel('Dein Name').fill(name);
    await dlg.getByRole('button', { name: /Über eigenen Server/ }).click();
    await dlg.getByLabel('Serveradresse').fill(serverUrl);
    return { page, dlg };
  };
  const [till, anna] = await Promise.all([open('Till'), open('Anna')]);
  await till.dlg.getByRole('button', { name: 'Tisch eröffnen' }).click();
  await expect(till.page.locator('.room-code')).toHaveText(/^[A-Z0-9]{6}$/);
  await anna.dlg.getByLabel('Spielcode').fill((await till.page.locator('.room-code').textContent())!.trim());
  await anna.dlg.getByRole('button', { name: 'Beitreten' }).click();
  await expect(till.page.locator('.lobby')).toContainText('Anna');
  await till.page.getByRole('button', { name: 'Spiel starten' }).click();
  const src = (p: Page) => p.locator('.mau-hand button.card img').first().getAttribute('src');
  await expect(anna.page.locator('.mau-hand button.card').first()).toBeVisible();
  const [tillBefore, annaBefore] = [await src(till.page), await src(anna.page)];

  const guest = await openSettings(anna.page);
  await expect(guest.getByRole('group', { name: 'Tempo der Computer' })).toHaveCount(0);
  await shot(anna.page, 'online-gast');
  await guest.getByRole('group', { name: 'Blatt' }).getByRole('button', { name: /Deutsch/ }).click();
  await close(anna.page);
  await expect.poll(() => src(anna.page)).not.toBe(annaBefore);
  expect(await src(till.page)).toBe(tillBefore);

  const host = await openSettings(till.page);
  await expect(host.getByRole('group', { name: 'Tempo der Computer' })).toBeVisible();
});
