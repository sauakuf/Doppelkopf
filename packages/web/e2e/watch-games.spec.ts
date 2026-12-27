import { type Browser, type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Zuschauen und Statistik bei Schafkopf, Mau-Mau, „Stiche ansagen“ und Schwimmen. */
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}-${test.info().project.name}.png` });
};
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const GAMES = [
  { id: 'schafkopf', storage: { 'schafkopf.rules.v1': '1' }, start: 'Mischen und geben', hands: 4, mine: '.skat-hand button.card', stats: 'Schafkopf-Statistik' },
  { id: 'maumau', storage: { 'maumau.rules.v1': '1', 'maumau.setup.v1': JSON.stringify({ seats: 6, games: 5 }) }, start: 'Austeilen', hands: 6, mine: '.mau-hand button.card', stats: 'Mau-Mau-Statistik' },
  { id: 'stiche', storage: { 'stiche.rules.v1': '1', 'stiche.setup.v1': JSON.stringify({ seats: 6, course: 'runter', top: 7 }) }, start: 'Austeilen', hands: 6, mine: '.skat-hand button.card', stats: 'Statistik Stiche ansagen' },
  { id: 'romme', storage: { 'romme.rules.v1': '1', 'romme.setup.v1': JSON.stringify({ seats: 6 }) }, start: 'Austeilen', hands: 6, mine: '.romme-hand button.card', stats: 'Rommé-Statistik' },
  { id: 'schwimmen', storage: { 'schwimmen.rules.v1': '1', 'schwimmen.setup.v1': JSON.stringify({ seats: 9, rules: { dealerChoice: false } }) }, start: /geben|Austeilen/, hands: 9, mine: '.sw-row.mine button.card', stats: 'Schwimmen-Statistik' },
] as const;

async function open(browser: Browser, name: string, g?: (typeof GAMES)[number]) {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL } = test.info().project.use;
  const page = await (await browser.newContext({ viewport, userAgent, deviceScaleFactor: process.env.SHOTS ? 2 : deviceScaleFactor, isMobile, hasTouch, baseURL })).newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Ruhiges Tempo: Beim Vergleichen der Karten soll möglichst kein Zug dazwischenkommen.
  await freshStart(page, {}, g ? { 'skat.prefs.v1': JSON.stringify({ deck: 'franzoesisch', tempo: 'ruhig' }), 'doppelkopf.game.v1': g.id, ...g.storage } : {});
  if (g) await page.getByRole('button', { name: g.start }).click();
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Mit anderen spielen' }).click();
  await page.getByRole('button', { name: 'Online spielen' }).click();
  const dlg = page.getByRole('dialog', { name: /online spielen/i });
  await dlg.getByLabel('Dein Name').fill(name);
  await dlg.getByRole('button', { name: /Über eigenen Server/ }).click();
  await dlg.getByLabel('Serveradresse').fill('http://127.0.0.1:8799');
  return { page, dlg, errors };
}

for (const g of GAMES)
  test(`zuschauen bei ${g.id}: alle Karten, eine Person, ausschalten`, async ({ browser }) => {
    // Ben kommt aus dem Doppelkopf: Der Code führt trotzdem an den richtigen Tisch.
    const [till, anna, ben] = await Promise.all([open(browser, 'Till', g), open(browser, 'Anna', g), open(browser, 'Ben')]);
    // Am Gerät des Gastgebers und am Server-Tisch: je zwei Spiele.
    if (g.id === 'maumau' || g.id === 'romme' || g.id === 'schwimmen') await till.dlg.getByRole('button', { name: /Der Server \(geheim\)/ }).click();
    await till.dlg.getByRole('button', { name: 'Tisch eröffnen' }).click();
    await expect(till.page.locator('.room-code')).toHaveText(/^[A-Z0-9]{6}$/);
    const code = (await till.page.locator('.room-code').textContent())!.trim();
    await anna.dlg.getByLabel('Spielcode').fill(code);
    await anna.dlg.getByRole('button', { name: 'Beitreten' }).click();
    await expect(till.page.locator('.lobby')).toContainText('Anna');
    await expect(till.page.getByLabel('Freunde dürfen zuschauen')).toBeChecked();
    await till.page.getByRole('button', { name: 'Spiel starten' }).click();
    await expect(anna.page.locator(g.mine).first()).toBeVisible();

    await ben.dlg.getByLabel('Spielcode').fill(code);
    await ben.dlg.getByRole('button', { name: 'Zuschauen' }).click();
    const b = ben.page;
    const open_ = b.getByRole('group', { name: /^Karten von / });
    await expect(b.locator('.me.watching')).toContainText('Du schaust zu.');
    await expect(open_).toHaveCount(g.hands);
    for (const p of [till, anna]) await expect(p.page.locator('.watchers')).toContainText('Schaut zu: Ben (alle Karten)');
    expect(await overflow(b)).toBeLessThanOrEqual(0);
    await shot(b, `${g.id}-alle`);

    await b.getByLabel('Karten zeigen').selectOption({ label: 'nur von Anna' });
    await expect(anna.page.locator('.watchers')).toContainText('Ben (deine Karten)');
    await expect(b.locator('.me.watching .seatinfo')).toContainText('Anna');
    const labels = (p: Page, sel: string) => p.locator(sel).evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')!.split(',')[0]!).sort());
    await expect(async () => expect(await labels(b, '.me.watching [role=group][aria-label="Karten von Anna"] [aria-label]')).toEqual(await labels(anna.page, g.mine))).toPass();
    if (g.id !== 'schwimmen') await expect(open_).toHaveCount(1);
    await shot(b, `${g.id}-eine`);

    // Neu verbinden: Die Auswahl bleibt.
    await b.context().setOffline(true);
    await b.context().setOffline(false);
    await expect(b.getByLabel('Karten zeigen')).toHaveValue('1');

    await till.page.getByLabel('Menü und Einstellungen').click();
    await till.page.getByRole('button', { name: 'Mein Profil' }).click();
    await till.page.getByRole('button', { name: 'Statistik', exact: true }).click();
    await expect(till.page.getByRole('dialog', { name: g.stats })).toBeVisible();
    await till.page.getByRole('button', { name: 'Schließen' }).click();
    await till.page.getByLabel('Menü und Einstellungen').click();
    await till.page.getByRole('button', { name: 'Zuschauer nicht mehr erlauben' }).click();
    await expect(b.getByRole('dialog', { name: 'Online-Spiel beendet' })).toContainText('keine Zuschauer');
    for (const p of [till, anna, ben]) expect(p.errors).toEqual([]);
  });

test('Statistik: ein Spiel gegen Computer zählt, auch nach dem Neuladen nur einmal', async ({ page }) => {
  // Nur eine Karte im ersten Spiel: ansagen, legen, eintragen.
  await freshStart(page, {}, { 'skat.prefs.v1': JSON.stringify({ tempo: 'schnell' }), 'doppelkopf.game.v1': 'stiche', 'stiche.rules.v1': '1', 'stiche.setup.v1': JSON.stringify({ seats: 3, course: 'hoch', top: 5 }) });
  await page.getByRole('button', { name: 'Austeilen' }).click();
  await page.locator('.st-bids button:enabled').first().click();
  await page.getByRole('button', { name: 'Nächstes Spiel' }).click();
  await expect(page.getByText('Spiel 2 von 5')).toBeVisible();
  await page.reload();
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Mein Profil' }).click();
  await page.getByRole('button', { name: 'Statistik', exact: true }).click();
  const dlg = page.getByRole('dialog', { name: 'Statistik Stiche ansagen' });
  await expect(dlg.locator('tr.mine td').nth(3)).toHaveText('1');
  await shot(page, 'statistik');
  await dlg.getByRole('tab', { name: 'Letzte Partien' }).click();
  await expect(dlg.locator('li')).toHaveCount(1);
  await expect(dlg.locator('li')).toContainText('1 Spiel · nicht beendet');
  await shot(page, 'statistik-partien');
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});
