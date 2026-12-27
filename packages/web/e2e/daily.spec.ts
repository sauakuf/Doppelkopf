import { expect, test } from '@playwright/test';
import { createAccount, fastBots, freshStart, playUntil } from './helpers';

// Zugang wie in den Apps (anderer Ursprung als der Server, deshalb Prüfwert statt Cookie).
const SERVER = 'http://127.0.0.1:8799';

test('Blatt des Tages: spielen, neu laden, Ergebnis mit anderen vergleichen', async ({ page }, info) => {
  await freshStart(page, { tips: true }, { 'doppelkopf.beta.v1': JSON.stringify({ server: SERVER, key: 'test', hashed: true }) });
  const open = async () => {
    await page.getByLabel('Menü und Einstellungen').click();
    await page.getByRole('button', { name: 'Üben', exact: true }).click();
    await page.getByRole('button', { name: 'Blatt des Tages' }).click();
  };
  await open();
  const dialog = page.getByRole('dialog', { name: 'Blatt des Tages' });
  await dialog.getByRole('button', { name: 'Karten aufnehmen' }).click();
  await expect(page.getByText(/Blatt des Tages, \d+\. /)).toBeVisible();
  await expect(page.locator('button.card')).toHaveCount(12);

  // Nach dem Neuladen geht dasselbe Spiel weiter, ohne neuen Versuch.
  await playUntil(page, async () => (await page.locator('button.card').count()) <= 10);
  await expect(page.getByRole('button', { name: '💡 Tipp' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /zurücknehmen/ })).toHaveCount(0);
  const cards = await page.locator('button.card').count();
  await page.reload();
  await open();
  await expect(page.locator('button.card')).toHaveCount(cards);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/spiel-${info.project.name}.png` });

  await fastBots(page);
  const compare = page.getByRole('button', { name: 'Ergebnisse vergleichen' });
  await playUntil(page, () => compare.isVisible());
  await compare.click();

  // Ohne Konto sieht man das eigene Ergebnis; mit Konto steht man in der Liste.
  await expect(dialog.getByText(/für dich/)).toBeVisible();
  const name = `T${info.project.name}${Date.now() % 1e6}`;
  await dialog.getByLabel('Name für das Konto').fill(name);
  await createAccount(page);
  await expect(dialog.locator('tr.mine')).toContainText(name);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/liste-${info.project.name}.png` });

  // Zurück am normalen Tisch; beim nächsten Öffnen kommt gleich die Liste.
  await dialog.getByRole('button', { name: 'Zurück zum Tisch' }).click();
  await expect(page.getByText('Runde 1 von 16')).toBeVisible();
  await open();
  await expect(dialog.locator('tr.mine')).toContainText(name);
  await dialog.getByRole('button', { name: 'Spiel ansehen' }).click();
  await expect(compare).toBeVisible();
});
