import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Der Mensch hat beide Karo-Asse und ist am Zug. */
const TABLE = readFileSync(new URL('./fixtures/schweine.json', import.meta.url), 'utf8');

test('Schwein-Bild: auf dem Handy kurz eingeblendet, am PC oben links bis zum Spielende', async ({ page }, info) => {
  await freshStart(page, {}, { 'doppelkopf.table.v1': TABLE });
  const flash = page.locator('.banner .pig-flash');
  const corner = page.locator('.pig-corner img');
  await expect(page.locator('button.card.playable').first()).toBeVisible();
  await expect(corner).toHaveCount(0);
  const ace = page.getByRole('button', { name: /^Karo Ass/ }).first();
  await ace.focus();
  await page.keyboard.press('Enter');
  const [shown, hidden] = info.project.name === 'handy' ? [flash, corner.first()] : [corner.first(), flash];
  await expect(shown).toBeVisible();
  await expect(shown).toHaveAttribute('src', /schweine\/schwein\.webp$/);
  // Die Datei ist da und quadratisch zu sehen.
  expect(await shown.evaluate(async (i: HTMLImageElement) => (await i.decode(), i.naturalWidth))).toBeGreaterThan(0);
  const box = (await shown.boundingBox())!;
  expect(Math.abs(box.width - box.height)).toBeLessThan(2);
  await expect(hidden).toBeHidden();
  // Die Einblendung geht von selbst weg, das Bild oben links bleibt.
  await expect(flash).toHaveCount(0, { timeout: 15_000 });
  if (info.project.name === 'desktop') await expect(corner.first()).toBeVisible();
});
