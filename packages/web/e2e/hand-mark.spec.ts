import { type Browser, type Page, expect, test } from '@playwright/test';
import { fastBots, freshStart, playUntil } from './helpers';

const LABEL = 'Blatt nach dem Spiel speichern';
const stored = (p: Page) => p.evaluate(() => (JSON.parse(localStorage.getItem('doppelkopf.blaetter.v1') ?? '[]') as unknown[]).length);
const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${name}-${test.info().project.name}.png` });
};

test('Lesezeichen neben dem Namen: vor der ersten Karte vorgemerkt, nach dem Spiel gespeichert', async ({ page }) => {
  await freshStart(page);
  await fastBots(page);
  const mark = page.getByRole('button', { name: LABEL });
  const next = page.getByRole('button', { name: 'Nächste Runde' });
  const saved = page.getByRole('button', { name: 'Blatt gespeichert ✓', pressed: true });
  let checked = false;
  // Ein geschmissenes Spiel wird nicht gespeichert: dann das nächste.
  for (let game = 0; game < 5; game++) {
    await expect(mark).toHaveAttribute('aria-pressed', 'false');
    const box = (await mark.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    await mark.click();
    await expect(page.getByText('Blatt wird nach dem Spiel gespeichert')).toBeVisible();
    await expect(mark).toHaveAttribute('aria-pressed', 'true');
    if (!checked) {
      checked = true;
      await shot(page, 'vorgemerkt');
      await mark.click();
      await expect(mark).toHaveAttribute('aria-pressed', 'false');
      await mark.click();
      // Auch nach dem Neuladen noch vorgemerkt.
      await page.reload();
      await expect(mark).toHaveAttribute('aria-pressed', 'true');
    }
    expect(await stored(page)).toBe(0);
    // Mit der ersten Karte auf dem Tisch, egal von wem, ist das Lesezeichen weg.
    await playUntil(page, async () => (await page.locator('.trick .tc').count()) > 0 || (await next.isVisible()));
    await expect(mark).toHaveCount(0);
    await playUntil(page, () => next.isVisible());
    // Den Knopf gibt es nur bei einem gewerteten Spiel. Gespeichert wird kurz nach dem Öffnen der Abrechnung, darauf wartet unten `saved`.
    if (await page.locator('.save-hand').isVisible()) break;
    await next.click();
  }
  await expect(saved).toBeVisible();
  await expect(page.getByText(/Auf diesem Gerät gespeichert/)).toBeVisible();
  expect(await stored(page)).toBe(1);
  await shot(page, 'gespeichert');
  // Der Knopf nimmt es wieder heraus, und es kommt nicht von selbst zurück.
  await saved.click();
  await expect(page.getByText(/Blatt entfernt/)).toBeVisible();
  expect(await stored(page)).toBe(0);
  await next.click();
  await expect(mark).toHaveAttribute('aria-pressed', 'false');
  expect(await stored(page)).toBe(0);
});

async function newPage(browser: Browser) {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL } = test.info().project.use;
  return (await browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL })).newPage();
}
async function openOnline(page: Page, name: string) {
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Mit anderen spielen' }).click();
  await page.getByRole('button', { name: 'Online spielen' }).click();
  const dlg = page.getByRole('dialog', { name: /online spielen/i });
  await dlg.getByLabel('Dein Name').fill(name);
  await dlg.getByRole('button', { name: /Über eigenen Server/ }).click();
  await dlg.getByLabel('Serveradresse').fill('http://127.0.0.1:8799');
  return dlg;
}

test('Lesezeichen online: gespeichert wird das ganze Spiel mit den Karten aller', async ({ browser }) => {
  const host = await newPage(browser);
  const guest = await newPage(browser);
  await freshStart(host);
  await fastBots(host);
  const hostDlg = await openOnline(host, 'Till');
  await hostDlg.getByRole('button', { name: 'Tisch eröffnen' }).click();
  await expect(host.locator('.room-code')).toHaveText(/^[A-Z0-9]{6}$/);
  const code = (await host.locator('.room-code').textContent())!.trim();
  await freshStart(guest);
  const guestDlg = await openOnline(guest, 'Anna');
  await guestDlg.getByLabel('Spielcode').fill(code);
  await guestDlg.getByRole('button', { name: 'Beitreten' }).click();
  await expect(host.locator('.lobby')).toContainText('Anna');
  await host.getByRole('button', { name: 'Spiel starten' }).click();
  for (const p of [host, guest]) await p.getByRole('button', { name: 'Los geht’s' }).click();

  const mark = guest.getByRole('button', { name: LABEL });
  const next = (p: Page) => p.getByRole('button', { name: 'Nächste Runde' });
  for (let game = 0; game < 5 && (await stored(guest)) === 0; game++) {
    await mark.click();
    const box = (await mark.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(guest.viewportSize()!.width);
    if (game === 0) await shot(guest, 'online');
    await Promise.all([host, guest].map((p) => playUntil(p, () => next(p).isVisible())));
    await guest.waitForTimeout(500);
    if ((await stored(guest)) === 0) for (const p of [host, guest]) await next(p).click();
  }
  await expect(guest.getByRole('button', { name: 'Blatt gespeichert ✓', pressed: true })).toBeVisible();
  const hands = await guest.evaluate(() => JSON.parse(localStorage.getItem('doppelkopf.blaetter.v1')!)[0].game.hands as string[][]);
  expect(new Set(hands.flat()).size).toBe(48);
  expect(await stored(host)).toBe(0);
});
