import { type Browser, type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Testserver aus playwright.config.ts (e2e/dev-server-runner.mjs). */
const serverUrl = 'http://127.0.0.1:8799';
const storage = (setup: object = {}) => ({
  'maumau.rules.v1': '1',
  'skat.prefs.v1': JSON.stringify({ deck: 'franzoesisch', tempo: 'schnell' }),
  'maumau.setup.v1': JSON.stringify(setup),
});

/** Mit SHOTS=Ordner entstehen Bildschirmfotos (zum Anschauen, nicht Teil der Prüfung). */
const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
};

/** Ein Schritt am eigenen Zug: Mau sagen, Farbe wünschen, legen, ziehen oder weitergeben. */
async function step(page: Page): Promise<boolean> {
  const hand = page.locator('.mau-hand');
  for (const l of [
    page.getByRole('button', { name: 'Mau!' }),
    page.getByRole('group', { name: 'Farbe wünschen' }).getByRole('button', { name: 'Herz' }),
    hand.locator('button.card.playable').first(),
    page.locator('.mau-buttons').getByRole('button', { name: /ziehen$/ }),
    page.getByRole('button', { name: 'Weitergeben' }),
  ])
    // Klick direkt auf das Element: Auf dem Handy überdecken sich die Karten.
    if (await l.isVisible().catch(() => false)) return l.dispatchEvent('click', undefined, { timeout: 2000 }).then(() => true, () => false);
  return false;
}

async function playGame(pages: Page[]) {
  const done = async () => (await Promise.all(pages.map((p) => p.locator('.skat-result').isVisible()))).every(Boolean);
  for (let i = 0; i < 1500 && !(await done()); i++) {
    let moved = false;
    for (const p of pages) moved = (await step(p)) || moved;
    if (!moved) await pages[0]!.waitForTimeout(80);
  }
  for (const p of pages) await expect(p.locator('.skat-result')).toContainText('Mau-Mau!');
}

test('Mau-Mau gegen Computer: über die Spielauswahl, ein Spiel bis zum Ergebnis, Stand bleibt', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const { 'maumau.rules.v1': _, ...first } = storage();
  await freshStart(page, {}, first);
  await page.getByRole('button', { name: 'Spiel wechseln' }).click();
  await page.getByRole('group', { name: 'Spiele' }).getByRole('button', { name: /^Mau-Mau/ }).click();
  // Beim ersten Mal kommen die Regeln, dann die Einstellungen der Partie.
  await page.getByRole('dialog', { name: 'So geht Mau-Mau' }).getByRole('button', { name: 'Verstanden' }).click();
  const setup = page.getByRole('dialog', { name: 'Neue Partie Mau-Mau' });
  await expect(setup).toBeVisible();
  // Die Regeln zum Aufklappen folgen den Schaltern.
  await setup.getByText('So geht Mau-Mau').click();
  await expect(setup.getByText(/Die Richtung wechselt/)).toHaveCount(0);
  await setup.getByRole('checkbox', { name: /^9 wechselt/ }).check();
  await expect(setup.getByText(/Die Richtung wechselt/)).toBeVisible();
  await setup.getByRole('checkbox', { name: /^9 wechselt/ }).uncheck();
  await shot(page, 'setup');
  await page.getByRole('button', { name: 'Austeilen' }).click();
  await expect(page.getByRole('heading', { name: 'Mau-Mau' })).toBeVisible();
  await expect(page.locator('.mau-opps .opp')).toHaveCount(3);
  await expect(page.locator('.mau-hand button.card').first()).toBeVisible();
  await shot(page, 'tisch');

  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Üben', exact: true }).click();
  await page.getByRole('button', { name: 'Regeln lernen' }).click();
  await expect(page.getByRole('dialog', { name: 'So geht Mau-Mau' })).toBeVisible();
  await shot(page, 'regeln');
  await page.getByRole('button', { name: 'Verstanden' }).click();

  await playGame([page]);
  await shot(page, 'ergebnis');
  await page.getByRole('button', { name: 'Nächstes Spiel' }).click();
  await expect(page.getByText('Spiel 2 von 10')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Spiel 2 von 10')).toBeVisible();
  // Nichts ragt seitlich heraus.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

async function newPage(browser: Browser) {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL } = test.info().project.use;
  const page = await (await browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL })).newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return { page, errors };
}

async function openOnline(page: Page, name: string) {
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Mit anderen spielen' }).click();
  await page.getByRole('button', { name: 'Online spielen' }).click();
  const dlg = page.getByRole('dialog', { name: /online spielen/i });
  await dlg.getByLabel('Dein Name').fill(name);
  await dlg.getByRole('button', { name: /Über eigenen Server/ }).click();
  await dlg.getByLabel('Serveradresse').fill(serverUrl);
  return dlg;
}

for (const secret of [false, true])
  test(`Mau-Mau online${secret ? ' am Server-Tisch (geheim)' : ''}: zwei Menschen und ein Computer`, async ({ browser }) => {
    const host = await newPage(browser);
    const guest = await newPage(browser);
    const both = [host.page, guest.page];
    await freshStart(host.page, {}, { ...storage({ seats: 3, games: 5, rules: { rematch: secret } }), 'doppelkopf.game.v1': 'maumau' });
    await host.page.getByRole('button', { name: 'Austeilen' }).click();
    const hostDlg = await openOnline(host.page, 'Till');
    if (secret) await hostDlg.getByRole('button', { name: /Der Server \(geheim\)/ }).click();
    await hostDlg.getByRole('button', { name: 'Tisch eröffnen' }).click();
    await expect(host.page.locator('.room-code')).toHaveText(/^[A-Z0-9]{6}$/);
    const code = (await host.page.locator('.room-code').textContent())!.trim();
    await expect(host.page.getByRole('button', { name: 'Spiel starten' })).toBeDisabled();

    await freshStart(guest.page);
    const guestDlg = await openOnline(guest.page, 'Anna');
    await guestDlg.getByLabel('Spielcode').fill(code);
    await guestDlg.getByRole('button', { name: 'Beitreten' }).click();
    await expect(guest.page.getByRole('dialog', { name: `Mau-Mau-Tisch ${code}` })).toBeVisible();
    await expect(host.page.locator('.lobby')).toContainText('Anna');
    await shot(host.page, `lobby${secret ? '-geheim' : ''}`);
    await host.page.getByRole('button', { name: 'Spiel starten' }).click();
    for (const p of both) {
      await expect(p.locator('.online-chip')).toContainText(code);
      await expect(p.locator('.mau-opps .opp')).toHaveCount(2);
    }
    await expect(host.page.locator('.mau-opps')).toContainText('Anna');
    await expect(guest.page.locator('.mau-opps')).toContainText('Till');
    await playGame(both);
    await shot(guest.page, 'online-ergebnis');
    const revanche = (p: Page) => p.getByRole('button', { name: 'Revanche, gleiches Blatt' });
    if (secret) {
      await revanche(host.page).click();
      await expect(guest.page.getByText('Till möchte eine Revanche mit denselben Karten.')).toBeVisible();
      await expect(host.page.getByRole('button', { name: 'Revanche gewünscht ✓' })).toBeVisible();
      await shot(guest.page, 'online-revanche');
      await revanche(guest.page).click();
      for (const p of both) await expect(p.getByText('Revanche: gleiche Karten')).toBeVisible();
    } else {
      await expect(revanche(host.page)).toHaveCount(0);
      await host.page.getByRole('button', { name: 'Nächstes Spiel' }).click();
      await expect(host.page.getByRole('button', { name: 'Warte auf Anna' })).toBeVisible();
      await guest.page.getByRole('button', { name: 'Nächstes Spiel' }).click();
    }
    for (const p of both) await expect(p.getByText('Spiel 2 von 5')).toBeVisible();
    expect([...host.errors, ...guest.errors]).toEqual([]);
  });
