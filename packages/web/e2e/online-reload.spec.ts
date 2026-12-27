import { type Browser, type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** „Karten neu laden“: Eine Karte, die unterwegs verloren ging, erscheint nach dem Knopfdruck. */
const serverUrl = 'http://127.0.0.1:8799';

async function newPage(browser: Browser) {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL } = test.info().project.use;
  const ctx = await browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL });
  return ctx.newPage();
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

for (const dead of [false, true])
  test(`Karten neu laden: ${dead ? 'tote Verbindung wird ersetzt' : 'verlorener Stand kommt nach'}`, async ({ browser }) => {
    test.setTimeout(60_000);
    const host = await newPage(browser);
    const guest = await newPage(browser);
    // Leitung zu Anna: `lose` verschluckt, was der Tisch schickt; `dead` dazu auch, was Anna auf der ersten Verbindung schickt.
    let lose = false;
    let sockets = 0;
    await guest.routeWebSocket(/\/room\//, (ws) => {
      const first = ++sockets === 1;
      const server = ws.connectToServer();
      server.onMessage((m) => void (!(lose && first) && ws.send(m)));
      ws.onMessage((m) => void (!(lose && first && dead) && server.send(m)));
    });
    await freshStart(host);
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

    // Bis Till eine Karte legen darf; beide melden gesund, Anna spielt mit.
    const mine = (p: Page) => p.locator('button.card.playable').first();
    await expect(async () => {
      for (const p of [host, guest]) {
        const gesund = p.getByRole('button', { name: 'Gesund', exact: true });
        if (await gesund.isVisible()) await gesund.click({ timeout: 500 }).catch(() => undefined);
      }
      if (await mine(host).isVisible()) return;
      if (await mine(guest).isVisible()) {
        await mine(guest).focus({ timeout: 500 }).catch(() => undefined);
        await guest.keyboard.press('Enter');
      }
      expect(await mine(host).isVisible()).toBe(true);
    }).toPass({ timeout: 40_000, intervals: [200] });
    const table = (p: Page) => p.locator('.trick .tc img').evaluateAll((l) => l.map((i) => (i as HTMLImageElement).getAttribute('src')));
    await expect.poll(() => table(guest)).toEqual(await table(host));

    lose = true;
    const before = await table(guest);
    const card = mine(host);
    const src = await card.locator('img').getAttribute('src');
    await card.focus();
    await host.keyboard.press('Enter');
    await expect.poll(() => table(host)).toContain(src);
    expect(await table(guest)).toEqual(before);

    if (!dead) lose = false;
    await guest.getByRole('button', { name: 'Karten neu laden' }).click();
    await expect(guest.getByText('Karten sind aktuell')).toBeVisible({ timeout: 15_000 });
    if (process.env.SHOTS) await guest.screenshot({ path: `${process.env.SHOTS}/neu-laden-${test.info().project.name}-${dead}.png` });
    await expect.poll(async () => (await table(guest)).join()).toBe((await table(host)).join());
    expect(sockets).toBe(dead ? 2 : 1);

    // Auch beim Gastgeber: Verbindung erneuert, Anna bleibt am Tisch.
    await host.getByRole('button', { name: 'Karten neu laden' }).click();
    await expect(host.getByText('Karten sind aktuell')).toBeVisible();
    await expect(host.getByText('hat die Verbindung verloren')).toHaveCount(0);
    if (process.env.SHOTS) await host.screenshot({ path: `${process.env.SHOTS}/neu-laden-host-${test.info().project.name}-${dead}.png` });
  });
