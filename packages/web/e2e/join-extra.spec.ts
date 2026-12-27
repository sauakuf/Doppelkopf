import { type Browser, type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Am laufenden Tisch sitzen vier Menschen: Ben fragt, alle stimmen zu, und ab dem nächsten Geben spielen sie zu fünft. */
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

/** Was gerade ansteht: „gesund“ melden, die erste erlaubte Karte legen oder „weiter“. */
async function step(page: Page): Promise<boolean> {
  const next = [
    page.getByRole('button', { name: 'Los geht’s' }),
    page.getByRole('button', { name: 'Gesund', exact: true }),
    page.getByRole('button', { name: /^Nächste Runde/ }),
  ];
  for (const b of next) if (await b.first().isVisible()) return b.first().click({ timeout: 2000 }).then(() => true, () => false);
  const card = page.locator('button.card.playable').first();
  if (await card.isVisible()) return card.dispatchEvent('click', undefined, { timeout: 2000 }).then(() => true, () => false);
  return false;
}

for (const secret of [false, true])
  test(`Fünfter Mensch${secret ? ' am Server-Tisch' : ''}: fragen, alle stimmen zu, ab dem nächsten Geben dabei`, async ({ browser }) => {
    test.setTimeout(170_000);
    const people = await Promise.all(['Till', 'Anna', 'Cleo', 'Dora'].map((n) => open(browser, n)));
    const [till, anna] = people;
    if (secret) await till!.dlg.getByRole('button', { name: /Der Server \(geheim\)/ }).click();
    await till!.dlg.getByRole('button', { name: 'Tisch eröffnen' }).click();
    await expect(till!.page.locator('.room-code')).toHaveText(/^[A-Z0-9]{6}$/);
    const code = (await till!.page.locator('.room-code').textContent())!.trim();
    for (const p of people.slice(1)) {
      await p.dlg.getByLabel('Spielcode').fill(code);
      await p.dlg.getByRole('button', { name: 'Beitreten' }).click();
      await expect(p.page.locator('.lobby')).toBeVisible();
    }
    await expect(till!.page.locator('.lobby')).toContainText('Dora');
    await till!.page.getByRole('button', { name: 'Spiel starten' }).click();
    for (const p of people) await p.page.getByRole('button', { name: 'Los geht’s' }).click();

    const ben = await open(browser, 'Ben');
    await ben.dlg.getByLabel('Spielcode').fill(code);
    await ben.dlg.getByRole('button', { name: 'Beitreten' }).click();
    const wait = ben.page.getByRole('dialog', { name: 'Das Spiel läuft schon' });
    await expect(wait).toContainText('Dann seid ihr zu fünft, und reihum setzt einer aus.');
    await expect(anna!.page.locator('.away-bar')).toContainText('Ben möchte ab dem nächsten Geben mitspielen.');
    await shot(ben.page, 'fragen');
    await shot(anna!.page, 'abstimmung');
    for (const p of people) await p.page.locator('.away-bar').getByRole('button', { name: 'Einverstanden' }).click();
    await expect(wait).toContainText('Alle sind einverstanden.');
    await expect(anna!.page.locator('.away-bar')).toContainText('Ben spielt ab dem nächsten Geben mit.');

    for (let i = 0; i < 1500 && (await wait.isVisible()); i++) {
      let moved = false;
      for (const p of people) moved = (await step(p.page)) || moved;
      if (!moved) await ben.page.waitForTimeout(50);
    }
    await expect(wait).toHaveCount(0);
    await ben.page.getByRole('button', { name: 'Los geht’s' }).click({ timeout: 5000 }).catch(() => {});
    await shot(ben.page, 'dabei');
    await shot(anna!.page, 'zu-fuenft');
    await expect(anna!.page.locator('.away-bar')).toHaveCount(0);
    await expect(anna!.page.getByText('Ben', { exact: true }).first()).toBeVisible();
    for (const p of [...people, ben]) expect(p.errors).toEqual([]);
  });
