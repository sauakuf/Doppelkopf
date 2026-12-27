import { type Browser, type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Am laufenden Tisch einsteigen: Ben kommt zu spät und übernimmt mit Zustimmung der anderen sofort den Computer. */
const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
};

async function open(browser: Browser, name: string) {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL } = test.info().project.use;
  const page = await (await browser.newContext({ viewport, userAgent, deviceScaleFactor: process.env.SHOTS ? 2 : deviceScaleFactor, isMobile, hasTouch, baseURL })).newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await freshStart(page);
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
  test(`sofort einsteigen${secret ? ' am Server-Tisch' : ''}: die anderen stimmen zu, dann spielt Ben selbst`, async ({ browser }) => {
    test.setTimeout(90_000);
    const [till, anna, ben] = await Promise.all(['Till', 'Anna', 'Ben'].map((n) => open(browser, n)));
    if (secret) await till!.dlg.getByRole('button', { name: /Der Server \(geheim\)/ }).click();
    await till!.dlg.getByRole('button', { name: 'Tisch eröffnen' }).click();
    await expect(till!.page.locator('.room-code')).toHaveText(/^[A-Z0-9]{6}$/);
    const code = (await till!.page.locator('.room-code').textContent())!.trim();
    await anna!.dlg.getByLabel('Spielcode').fill(code);
    await anna!.dlg.getByRole('button', { name: 'Beitreten' }).click();
    await expect(till!.page.locator('.lobby')).toContainText('Anna');
    await till!.page.getByRole('button', { name: 'Spiel starten' }).click();
    for (const p of [till!, anna!]) await p.page.getByRole('button', { name: 'Los geht’s' }).click();

    await ben!.dlg.getByLabel('Spielcode').fill(code);
    await ben!.dlg.getByRole('button', { name: 'Beitreten' }).click();
    const wait = ben!.page.getByRole('dialog', { name: 'Das Spiel läuft schon' });
    await expect(wait).toContainText('Beim nächsten Geben bist du dabei.');
    await expect(anna!.page.locator('.away-bar')).toContainText('Ben steigt beim nächsten Geben für');
    await shot(ben!.page, 'warten');
    await wait.getByRole('button', { name: /Sofort mitspielen/ }).click();
    await expect(wait).toContainText('Es fehlt noch: Till, Anna.');
    await expect(anna!.page.locator('.away-bar')).toContainText('Ben möchte sofort für');
    await shot(anna!.page, 'abstimmung');
    for (const p of [till!, anna!]) await p.page.locator('.away-bar').getByRole('button', { name: 'Ja, sofort' }).click();

    await expect(ben!.page.locator('button.card')).not.toHaveCount(0);
    await ben!.page.getByRole('button', { name: 'Los geht’s' }).click();
    await shot(ben!.page, 'eingestiegen');
    for (const p of [till!, anna!]) {
      await expect(p.page.locator('.away-bar')).toHaveCount(0);
      await expect(p.page.getByText('Ben', { exact: true }).first()).toBeVisible();
    }
    for (const p of [till!, anna!, ben!]) expect(p.errors).toEqual([]);
  });
