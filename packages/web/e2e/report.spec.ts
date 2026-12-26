import { expect, test } from '@playwright/test';
import { fastBots, freshStart, playUntil } from './helpers';

test('Spielbericht: am Computer quer mit allen Stichen, auf dem Handy untereinander', async ({ page }) => {
  await freshStart(page);
  await fastBots(page);
  const save = page.getByRole('button', { name: 'Blatt speichern' });
  const next = page.getByRole('button', { name: 'Nächstes Spiel' });
  // Ein geschmissenes Spiel hat keine Stiche: dann das nächste.
  await playUntil(page, async () => {
    if (await save.isVisible()) return true;
    if (await next.isVisible()) await next.click();
    return false;
  });
  const report = page.getByRole('dialog');
  const tricks = report.getByRole('region', { name: 'Alle Stiche' });
  const ask = report.getByRole('button', { name: 'Was hätte ich besser spielen können?' });
  const fits = async () => expect(await report.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);
  if (test.info().project.name === 'handy') {
    await expect(tricks).toHaveCount(0);
    await expect(report.getByText('Alle Stiche ansehen')).toBeVisible();
    await expect(ask).toBeVisible();
    return fits();
  }
  await expect(tricks.locator('tbody img')).toHaveCount(48);
  await fits();
  await ask.click();
  const list = report.locator('.review');
  await expect(list).toBeVisible({ timeout: 60_000 });
  // Je Tipp zu einer Karte steht die bessere Karte unter dem Stich.
  await expect(tricks.locator('.better td:not(:empty)')).toHaveCount(await list.getByText(/gelegt, besser/).count());
  await fits();
  await expect(next).toBeInViewport();
  // Schmales Fenster: die bisherige Ansicht, die Tipps bleiben.
  await page.setViewportSize({ width: 900, height: 800 });
  await expect(tricks).toHaveCount(0);
  await expect(list).toBeVisible();
});
