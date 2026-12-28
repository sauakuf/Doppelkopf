import { expect, test } from '@playwright/test';
import { fastBots, freshStart, playUntil } from './helpers';

test('Siegerehrung nach der letzten Runde: erst das Treppchen, danach der Endstand, nach dem Neuladen nicht noch einmal', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await freshStart(page, { animate: true });
  await fastBots(page);
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Ich möchte aufhören' }).click();
  await page.getByRole('button', { name: /Nach dieser Runde/ }).click();
  const toEnd = page.getByRole('button', { name: 'Zur Siegerehrung' });
  await playUntil(page, () => toEnd.isVisible());
  await toEnd.click();

  const show = page.getByRole('dialog', { name: 'Siegerehrung' });
  const end = page.getByRole('dialog', { name: 'Endstand' });
  await expect(show).toBeVisible();
  await expect(end).toBeHidden();
  await expect(show.getByRole('button', { name: 'Zum Spielbericht' })).toBeVisible({ timeout: 30_000 });
  await expect(show.getByRole('status')).toHaveText(/gewinn|Gleichstand/);
  // Endet von selbst.
  await expect(end).toBeVisible({ timeout: 30_000 });
  await expect(show).toBeHidden();
  expect(errors).toEqual([]);

  await page.reload();
  await expect(end).toBeVisible();
  await expect(show).toBeHidden();
});
