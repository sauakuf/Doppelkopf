import { readFileSync } from 'node:fs';
import { type Browser, type Page, expect, test } from '@playwright/test';
import { fastBots, freshStart, playUntil } from './helpers';

/** Spielstand am Rundenende. */
const TABLE = readFileSync(new URL('./fixtures/evening.json', import.meta.url), 'utf8');
/** Testserver aus playwright.config.ts (e2e/dev-server-runner.mjs). */
const serverUrl = 'http://127.0.0.1:8799';

const idle = (p: Page) => p.getByRole('heading', { name: 'Gerade läuft kein Spiel' });
const end = (p: Page) => p.getByRole('dialog', { name: 'Endstand' });

/** Mit SHOTS=Ordner entstehen Bildschirmfotos (zum Anschauen, nicht Teil der Prüfung). */
const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-start-${name}.png` });
};

test('Rundenende: „Fertig“ beendet, ohne ein neues Spiel zu starten, auch nach dem Neuladen', async ({ page }) => {
  await freshStart(page, {}, { 'doppelkopf.table.v1': TABLE });
  await shot(page, 'endstand');
  await end(page).getByRole('button', { name: 'Fertig', exact: true }).click();
  await expect(idle(page)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('button.card')).toHaveCount(0);
  await shot(page, 'fertig');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await page.reload();
  await expect(idle(page)).toBeVisible();

  const start = page.getByRole('region', { name: 'Startansicht' });
  // Die Statistik mit Rangliste und Konto ist auch ohne laufendes Spiel erreichbar.
  await start.getByRole('button', { name: 'Mein Profil' }).click();
  await start.getByRole('button', { name: 'Statistik', exact: true }).click();
  const stats = page.getByRole('dialog', { name: 'Statistik' });
  await expect(stats.getByRole('button', { name: 'Rangliste' })).toBeVisible();
  await stats.getByRole('button', { name: 'Schließen' }).click();

  await start.getByRole('button', { name: 'Letzten Endstand ansehen' }).click();
  await end(page).getByRole('button', { name: 'Fertig', exact: true }).click();

  await start.getByRole('button', { name: 'Neues Spiel' }).click();
  const setup = page.getByRole('dialog', { name: 'Neues Spiel' });
  await setup.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(idle(page)).toBeVisible();
  await start.getByRole('button', { name: 'Neues Spiel' }).click();
  await setup.locator('button[type=submit]').click();
  await expect(page.getByText(/Runde 1 von/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Runde 1 von/)).toBeVisible();
});

test('Abrechnung mitten in der Runde: später weiterspielen', async ({ page }) => {
  await freshStart(page);
  await fastBots(page);
  const next = page.getByRole('button', { name: 'Nächste Runde' });
  await playUntil(page, () => next.isVisible());
  await page.getByRole('button', { name: 'Später weiterspielen' }).click();
  await expect(page.getByRole('heading', { name: 'Dein Spiel ist gespeichert' })).toBeVisible();
  await expect(next).toBeHidden();
  await shot(page, 'spaeter');
  await page.reload();
  await page.getByRole('button', { name: 'Weiterspielen', exact: true }).click();
  await next.click();
  await expect(page.getByText(/Runde 2 von/)).toBeVisible();
});

async function newPage(browser: Browser): Promise<Page> {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL } = test.info().project.use;
  return (await browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL })).newPage();
}

async function openOnline(p: Page, name: string) {
  await freshStart(p, {}, { 'doppelkopf.start.v1': '1' });
  const start = p.getByRole('region', { name: 'Startansicht' });
  await start.getByRole('button', { name: 'Mit anderen spielen' }).click();
  await start.getByRole('button', { name: 'Online spielen' }).click();
  const dlg = p.getByRole('dialog', { name: 'Online spielen' });
  await dlg.getByLabel('Dein Name').fill(name);
  await dlg.getByRole('button', { name: /Über eigenen Server/ }).click();
  await dlg.getByLabel('Serveradresse').fill(serverUrl);
  return dlg;
}

test('online: „Fertig“ verlässt den Tisch und führt zur Startansicht', async ({ browser }) => {
  const host = await newPage(browser);
  const guest = await newPage(browser);
  await (await openOnline(host, 'Till')).getByRole('button', { name: 'Tisch eröffnen' }).click();
  await expect(host.locator('.room-code')).toHaveText(/^[A-Z0-9]{6}$/);
  const code = (await host.locator('.room-code').textContent())!.trim();
  const dlg = await openOnline(guest, 'Anna');
  await dlg.getByLabel('Spielcode').fill(code);
  await dlg.getByRole('button', { name: 'Beitreten' }).click();
  await expect(host.locator('.lobby')).toContainText('Anna');
  await host.getByRole('button', { name: 'Spiel starten' }).click();
  for (const p of [host, guest]) await p.getByRole('button', { name: 'Los geht’s' }).click();

  const next = (p: Page) => p.getByRole('button', { name: 'Nächste Runde' });
  await Promise.all([host, guest].map((p) => playUntil(p, () => next(p).isVisible())));
  // Mitten in der Runde warten die anderen: Unterbrechen geht online nicht.
  await expect(guest.getByRole('button', { name: 'Später weiterspielen' })).toHaveCount(0);
  await guest.getByRole('dialog').getByRole('button', { name: 'Ich möchte aufhören' }).click();
  await next(host).click();
  for (const p of [host, guest]) await p.getByRole('button', { name: 'Sofort beenden' }).click();

  await end(guest).getByRole('button', { name: 'Fertig', exact: true }).click();
  await expect(idle(guest).or(guest.getByRole('heading', { name: 'Dein Spiel ist gespeichert' }))).toBeVisible();
  await expect(guest.locator('.online-chip')).toHaveCount(0);
  // Der Gastgeber sieht seinen Endstand weiter und hört dann selbst auf.
  await end(host).getByRole('button', { name: 'Fertig', exact: true }).click();
  await expect(host.getByRole('region', { name: 'Startansicht' })).toBeVisible();
  await expect(host.locator('.online-chip')).toHaveCount(0);
});
