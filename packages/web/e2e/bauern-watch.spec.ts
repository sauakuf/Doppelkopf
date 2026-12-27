import { type Browser, type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Bauernskat: Ben schaut zu, Anna verliert die Verbindung, Ben übernimmt ihren Platz. */
const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
};
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function open(browser: Browser, name: string) {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL } = test.info().project.use;
  const page = await (await browser.newContext({ viewport, userAgent, deviceScaleFactor: process.env.SHOTS ? 2 : deviceScaleFactor, isMobile, hasTouch, baseURL })).newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await freshStart(page, {}, { 'skat.tutorial.v1': '1', 'doppelkopf.game.v1': 'bauernskat' });
  await page.getByRole('button', { name: 'Austeilen' }).click();
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Mit anderen spielen' }).click();
  await page.getByRole('button', { name: 'Online spielen' }).click();
  const dlg = page.getByRole('dialog', { name: /online spielen/i });
  await dlg.getByLabel('Dein Name').fill(name);
  await dlg.getByRole('button', { name: /Über eigenen Server/ }).click();
  await dlg.getByLabel('Serveradresse').fill('http://127.0.0.1:8799');
  return { page, dlg, errors };
}

for (const secret of [false, true])
  test(`Bauernskat${secret ? ' am Server-Tisch' : ''}: zuschauen und einen verlassenen Platz übernehmen`, async ({ browser }) => {
    const [till, anna, ben] = await Promise.all(['Till', 'Anna', 'Ben'].map((n) => open(browser, n)));
    if (secret) await till!.dlg.getByRole('button', { name: /Der Server \(geheim\)/ }).click();
    await till!.dlg.getByRole('button', { name: 'Tisch eröffnen' }).click();
    await expect(till!.page.locator('.room-code')).toHaveText(/^[A-Z0-9]{6}$/);
    const code = (await till!.page.locator('.room-code').textContent())!.trim();
    await anna!.dlg.getByLabel('Spielcode').fill(code);
    await anna!.dlg.getByRole('button', { name: 'Beitreten' }).click();
    await expect(till!.page.locator('.lobby')).toContainText('Anna');
    await expect(till!.page.getByLabel('Freunde dürfen zuschauen')).toBeChecked();
    await till!.page.getByRole('button', { name: 'Spiel starten' }).click();
    await expect(anna!.page.locator('.stacks.mine')).toBeVisible();

    const b = ben!.page;
    await ben!.dlg.getByLabel('Spielcode').fill(code);
    await ben!.dlg.getByRole('button', { name: 'Zuschauen' }).click();
    await expect(b.locator('.me.watching')).toContainText('Du schaust zu');
    await expect(b.locator('.stacks').first().getByRole('img', { name: 'verdeckt' })).toHaveCount(4);
    await expect(b.locator('.table.bauern button')).toHaveCount(0);
    for (const p of [till!, anna!]) await expect(p.page.locator('.watchers')).toHaveText('👁 Schaut zu: Ben');

    // Ansagen, dann liegen bei allen dieselben offenen Karten.
    const grand = (p: Page) => p.locator('.declare-panel').getByRole('button', { name: 'Grand' });
    await expect(grand(till!.page).or(till!.page.getByText('Anna überlegt'))).toBeVisible();
    await grand((await grand(till!.page).isVisible()) ? till!.page : anna!.page).click();
    await expect(b.locator('.contract')).toContainText('spielt Grand');
    await expect(b.getByLabel('Stapel von Till').getByRole('img', { name: 'verdeckt' })).toHaveCount(0);
    expect(await overflow(b)).toBeLessThanOrEqual(0);
    await shot(b, 'zuschauen');

    await anna!.page.close();
    await till!.page.getByRole('button', { name: 'Durch Computer ersetzen?' }).click();
    await expect(b.locator('.away-bar')).toContainText('Du kannst den Platz von Anna übernehmen.');
    await b.getByRole('button', { name: 'Ab dem nächsten Geben mitspielen' }).click();
    await expect(till!.page.locator('.away-bar')).toContainText('Ben steigt beim nächsten Geben für Anna ein.');
    await shot(b, 'vorgemerkt');

    for (let i = 0; i < 1500 && !(await till!.page.locator('.skat-result').isVisible()); i++) {
      const card = till!.page.locator('.stacks.mine button.card.playable').first();
      const left = await till!.page.locator('.stacks.mine').locator('button.card, .under').count();
      const moved = left > 1 && (await card.isVisible()) && (await card.press('Enter', { timeout: 2000 }).then(() => true, () => false));
      if (!moved) await till!.page.waitForTimeout(50);
    }
    await expect(b.locator('.skat-result')).toContainText(/Till: .* · Anna: /);
    await shot(b, 'ergebnis');
    await till!.page.getByRole('button', { name: 'Nächstes Spiel' }).click();
    await expect(till!.page.locator('.opp')).toContainText('Ben');
    await expect(b.getByRole('group', { name: 'Deine Stapel' })).toBeVisible();
    await expect(b.locator('.opp')).toContainText('Till');
    await expect(b.getByText('Spiel 2 von 10')).toBeVisible();
    await expect(till!.page.locator('.away-bar')).toHaveCount(0);
    await shot(b, 'eingestiegen');
    for (const p of [till!, ben!]) expect(p.errors).toEqual([]);
  });
