import { type Browser, type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Mehr als vier am Tisch: Reihum wird ausgesetzt, gegen Computer und online. */
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}-${test.info().project.name}.png` });
};
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test('gegen Computer zu siebt: aussetzen, zuschauen, vorspulen', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Fester Zufallswert 7: Zu siebt gibst du dann selbst als Erster (7 % 7 = 0) und setzt gleich im ersten Spiel aus.
  await page.addInitScript(() => {
    const real = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = ((a: Uint8Array) => {
      real(a as Uint8Array<ArrayBuffer>);
      if ((a as unknown) instanceof Uint32Array && a.length === 1) a[0] = 7;
      return a;
    }) as typeof crypto.getRandomValues;
  });
  await freshStart(page);
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Neues Spiel' }).click();
  const dlg = page.getByRole('dialog', { name: 'Neues Spiel' });
  await dlg.getByLabel('Spieler am Tisch').selectOption('7');
  await expect(dlg.getByRole('combobox', { name: 'Runden' }).locator('option:checked')).toHaveText('28');
  await expect(dlg.getByLabel(/^Spielweise Computer/)).toHaveCount(6);
  await shot(page, 'neue-runde');
  await dlg.getByRole('button', { name: 'Mischen und geben' }).click();
  await expect(page.locator('.sitout-info')).toContainText('Setzen aus:');
  await expect(page.locator('.scores tbody').first().locator('tr')).toHaveCount(7);

  const watching = page.locator('.me.watching');
  await expect(watching).toContainText('Du gibst und setzt diesmal aus');
  await expect(page.locator('.opp')).toHaveCount(3);
  await expect(page.locator('button.card')).toHaveCount(0);
  await noSideScroll(page);
  await shot(page, 'zuschauen');
  await watching.getByRole('button', { name: /vorspulen/ }).click();
  const next = page.getByRole('button', { name: 'Nächste Runde' });
  await expect(next).toBeVisible({ timeout: 40_000 });
  await shot(page, 'abrechnung');
  await next.click();
  await expect(next).toBeHidden();
  expect(errors).toEqual([]);
});

/** Wie `playUntil`, aber mit mehreren Menschen: Dialoge können jederzeit verschwinden, und eine Armut wird abgelehnt. */
async function playOnline(page: Page, done: () => Promise<boolean>) {
  const deadline = Date.now() + 120_000;
  while (!(await done())) {
    expect(Date.now(), 'Spielende nicht erreicht').toBeLessThan(deadline);
    const button = page.getByRole('button', { name: /^(Gesund|Ablehnen)$/ }).first();
    const card = page.locator('button.card.playable').first();
    if (await button.isVisible()) await button.click({ timeout: 1000 }).catch(() => undefined);
    else if (await card.isVisible()) {
      await card.focus({ timeout: 1000 }).catch(() => undefined);
      await page.keyboard.press('Enter');
    }
    await page.waitForTimeout(100);
  }
}

async function open(browser: Browser, name: string) {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL } = test.info().project.use;
  const page = await (await browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL })).newPage();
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
  return { page, dlg, errors, name };
}

for (const secret of [false, true])
  test(`online zu fünft${secret ? ' am Server-Tisch' : ''}: einer setzt aus, die anderen spielen`, async ({ browser }) => {
    const all = await Promise.all(['Till', 'Anna', 'Ben', 'Cleo', 'Dirk'].map((n) => open(browser, n)));
    const [host, ...guests] = all;
    if (secret) await host!.dlg.getByRole('button', { name: /Der Server \(geheim\)/ }).click();
    await host!.dlg.getByRole('button', { name: 'Tisch eröffnen' }).click();
    await expect(host!.page.locator('.room-code')).toHaveText(/^[A-Z0-9]{6}$/);
    const code = (await host!.page.locator('.room-code').textContent())!.trim();
    for (const g of guests) {
      await g.dlg.getByLabel('Spielcode').fill(code);
      await g.dlg.getByRole('button', { name: 'Beitreten' }).click();
      await expect(host!.page.locator('.lobby')).toContainText(g.name);
    }
    await expect(host!.page.getByLabel('Spieler am Tisch')).toHaveValue('5');
    await shot(host!.page, `warteraum${secret ? '-geheim' : ''}`);
    await host!.page.getByRole('button', { name: 'Spiel starten' }).click();
    for (const p of all) {
      await expect(p.page.getByText('Ihr seid zu fünft.')).toBeVisible();
      await p.page.getByRole('button', { name: 'Los geht’s' }).click();
    }
    // Genau einer setzt aus, und alle sehen denselben Namen.
    const sitting = await Promise.all(all.map((p) => p.page.locator('.me.watching').isVisible()));
    expect(sitting.filter(Boolean)).toHaveLength(1);
    const sitter = all[sitting.indexOf(true)]!;
    for (const p of all) await expect(p.page.locator('.sitout-info')).toContainText(p === sitter ? 'Du (gibst)' : `${sitter.name} (gibt)`);
    await expect(sitter.page.getByRole('button', { name: /vorspulen/ })).toHaveCount(0);
    await shot(sitter.page, `online-aussetzen${secret ? '-geheim' : ''}`);
    // Ein Spiel ganz durch: Die vier Mitspieler spielen und drücken „Nächste Runde“, der Aussetzer muss nichts tun.
    const players = all.filter((p) => p !== sitter);
    await Promise.all(
      players.map(async ({ page }) => {
        const next = page.getByRole('button', { name: 'Nächste Runde' });
        await playOnline(page, () => next.isVisible());
        await next.click();
      }),
    );
    await expect(sitter.page.locator('.sitout-info')).not.toContainText('Du', { timeout: 15_000 });
    await expect(sitter.page.locator('button.card')).toHaveCount(12);
    for (const p of all) expect(p.errors).toEqual([]);
  });
