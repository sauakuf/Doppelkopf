import { type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

const serverUrl = 'http://127.0.0.1:8799';

const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
};

async function withAccount(page: Page, name: string): Promise<string> {
  const r = await page.request.post(`${serverUrl}/liga/konto-neu`, { data: { name } });
  const a = (await r.json()) as { id: string; name: string; secret: string };
  await freshStart(page, {}, { 'doppelkopf.account.v1': JSON.stringify({ server: serverUrl, ...a }), 'doppelkopf.online.v1': JSON.stringify({ name, way: 'server', serverUrl }) }, serverUrl);
  return a.secret;
}
const known = async (page: Page, secret: string) => (await page.request.post(`${serverUrl}/liga/konto`, { data: { secret } })).ok();

test('Konto in den Einstellungen löschen, mit Rückfrage', async ({ page }) => {
  const name = `Weg ${Math.random().toString(36).slice(2, 8)}`;
  const secret = await withAccount(page, name);
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Einstellungen', exact: true }).click();
  const dlg = page.getByRole('dialog', { name: 'Einstellungen' });
  await dlg.getByRole('searchbox').fill('konto löschen');
  await dlg.getByRole('button', { name: 'Konto löschen', exact: true }).click();
  await expect(dlg.getByText(`Konto „${name}“ endgültig löschen?`)).toBeVisible();
  await dlg.getByRole('button', { name: 'Endgültig löschen' }).scrollIntoViewIfNeeded();
  await shot(page, 'app');
  await dlg.getByRole('button', { name: 'Behalten' }).click();
  expect(await known(page, secret)).toBe(true);
  await dlg.getByRole('button', { name: 'Konto löschen', exact: true }).click();
  await dlg.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(dlg.getByText('Dein Spielerkonto ist gelöscht.')).toBeVisible();
  expect(await known(page, secret)).toBe(false);
  expect(await page.evaluate(() => localStorage.getItem('doppelkopf.account.v1'))).toBeNull();
});

test('Konto über die Webseite löschen, Datenschutzerklärung lesen', async ({ page }) => {
  const name = `Netz ${Math.random().toString(36).slice(2, 8)}`;
  const secret = await withAccount(page, name);
  await page.goto(`${serverUrl}/datenschutz`);
  await expect(page.getByRole('heading', { name: 'Datenschutzerklärung' })).toBeVisible();
  // Nichts ragt auf dem Handy über den Rand.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await shot(page, 'datenschutz');
  await page.getByRole('link', { name: 'Spielerkonto löschen' }).click();
  await shot(page, 'webseite');
  await page.getByLabel('Anmeldecode deines Kontos').fill(secret);
  await page.getByLabel(/endgültig löschen/).check();
  await page.getByRole('button', { name: 'Konto löschen' }).click();
  await expect(page.getByRole('status')).toContainText(name);
  expect(await known(page, secret)).toBe(false);
});
