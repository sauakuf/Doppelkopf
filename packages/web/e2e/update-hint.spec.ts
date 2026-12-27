import { readFile } from 'node:fs/promises';
import { type Server, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Neue Version auf dem Server: Der Knopf „Update“ erscheint neben der Rundenanzeige, ohne dass man neu lädt. */
const serverUrl = 'http://127.0.0.1:8799';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };

/** Eigener Dateiserver je Test, der eine „neue Version“ (geändertes sw.js) ausliefern kann. */
let server: Server;
let base = '';
let deployed = false;

/** Neue Version bereitstellen und zur Seite zurückkehren. */
async function deploy(page: Page) {
  deployed = true;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

test.describe('Update-Hinweis', () => {
  test.beforeEach(async ({ page }) => {
    deployed = false;
    server = createServer(async (req, res) => {
      const path = normalize(new URL(req.url!, 'http://x').pathname);
      try {
        const body = await readFile(join(dist, path === '/' ? 'index.html' : path));
        res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? (path === '/' ? 'text/html' : 'application/octet-stream'), 'cache-control': 'no-store' });
        res.end(deployed && path === '/sw.js' ? `${body.toString()}\n// neue Version` : body);
      } catch {
        res.writeHead(404).end();
      }
    });
    await new Promise<void>((r) => server.listen(0, r));
    base = `http://localhost:${(server.address() as AddressInfo).port}/`;
    await freshStart(page, {}, {}, base);
    // Erst wenn die erste Version aktiv ist, gilt eine weitere als Update.
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await expect(page.getByRole('button', { name: 'Update', exact: true })).toHaveCount(0);
  });

  test.afterEach(() => {
    server.closeAllConnections();
    server.close();
  });

  test('am eigenen Tisch lädt ein Tipp die neue Version', async ({ page }) => {
    await deploy(page);
    const hint = page.locator('.info').getByRole('button', { name: 'Update', exact: true });
    await expect(hint).toBeVisible({ timeout: 30_000 });
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/update-${test.info().project.name}.png` });
    await Promise.all([page.waitForEvent('load'), hint.click()]);
    await expect(page.locator('.info')).toContainText('Runde 1 von');
    await expect(hint).toHaveCount(0);
  });

  test('am Online-Tisch wird nicht neu geladen, auch wenn ein anderer Tab aktualisiert', async ({ page }) => {
    await page.getByLabel('Menü und Einstellungen').click();
    await page.getByRole('button', { name: 'Mit anderen spielen' }).click();
    await page.getByRole('button', { name: 'Online spielen' }).click();
    const dlg = page.getByRole('dialog', { name: /online spielen/i });
    await dlg.getByLabel('Dein Name').fill('Till');
    await dlg.getByRole('button', { name: /Über eigenen Server/ }).click();
    await dlg.getByLabel('Serveradresse').fill(serverUrl);
    await dlg.getByRole('button', { name: /Der Server \(geheim\)/ }).click();
    await dlg.getByRole('button', { name: 'Tisch eröffnen' }).click();
    await page.getByRole('button', { name: 'Spiel starten' }).click();
    await page.getByRole('button', { name: 'Los geht’s' }).click();
    await deploy(page);
    const hint = page.locator('.info').getByRole('button', { name: 'Update', exact: true });
    await expect(hint).toBeVisible({ timeout: 30_000 });
    await page.evaluate(() => void ((window as { marke?: boolean }).marke = true));
    await hint.click();
    await expect(page.getByRole('dialog', { name: 'Neue Version verfügbar' })).toBeVisible();
    await page.getByRole('button', { name: 'Verstanden' }).click();
    // Ein anderer Tab aktiviert die neue Version.
    await page.evaluate(async () => {
      const changed = new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
      (await navigator.serviceWorker.getRegistration())!.waiting!.postMessage('skipWaiting');
      await changed;
    });
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => (window as { marke?: boolean }).marke)).toBe(true);
    await expect(page.locator('.online-chip')).toBeVisible();
    // Nach dem Verlassen lädt der Knopf die schon aktive Version.
    await page.getByLabel('Menü und Einstellungen').click();
    await page.getByRole('button', { name: 'Online-Tisch verlassen' }).click();
    await Promise.all([page.waitForEvent('load'), hint.click()]);
    await expect(hint).toHaveCount(0);
  });
});
