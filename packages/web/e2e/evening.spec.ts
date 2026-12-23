import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Spielstand am Rundenende: eine Runde zu viert, vier Spiele. */
const TABLE = readFileSync(new URL('./fixtures/evening.json', import.meta.url), 'utf8');

test('Rückblick auf den Abend: Kurve, Wendepunkte mit Replay und ein Titel für jeden', async ({ page }) => {
  await freshStart(page, {}, { 'doppelkopf.table.v1': TABLE });
  await page.getByRole('button', { name: /^Rückblick auf den Abend/ }).click();
  const dlg = page.getByRole('dialog', { name: 'Rückblick auf den Abend' });
  await expect(dlg.locator('.titles li')).toHaveCount(4);
  // Nichts ragt seitlich heraus.
  expect(await dlg.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);
  const turns = dlg.getByRole('button', { name: /Replay ansehen/ });
  await expect(turns).toHaveCount(2);
  await turns.last().click();
  await expect(page.getByRole('dialog', { name: 'Replay' })).toBeVisible();
  await page.getByRole('button', { name: 'Zurück zum Rückblick' }).click();
  await expect(turns.last()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  await expect(page.getByRole('dialog', { name: 'Rundenende' })).toBeVisible();
});
