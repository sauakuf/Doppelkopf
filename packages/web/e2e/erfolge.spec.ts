import { expect, test } from '@playwright/test';
import { fastBots, freshStart, playUntil } from './helpers';

test('Erfolge: neue Karte wird eingeblendet und steht in der Sammlung', async ({ page }) => {
  // 99 Runden aus dem Jahresrückblick: Das nächste Spiel bringt „Hundert voll“.
  const games = Array.from({ length: 99 }, () => ({ s: 0, r: 1, k: 'normal', pts: [1, 1, -1, -1], re: [0, 1], win: 're' }));
  const year = [{ id: 'alt', t: '2026-12-01T18:00:00Z', names: ['Du', 'A', 'B', 'C'], me: 0, bots: [null, 'mittel', 'mittel', 'mittel'], rounds: 25, games, done: true }];
  await freshStart(page, {}, { 'doppelkopf.year.v1': JSON.stringify(year) });
  await fastBots(page);
  const next = page.getByRole('button', { name: 'Nächstes Spiel' });
  await playUntil(page, () => next.isVisible());
  await next.click();
  await expect(page.locator('.ek-toast')).toBeVisible();
  await page.locator('.ek-toast').getByRole('button', { name: 'Ansehen' }).click();

  const dlg = page.getByRole('dialog', { name: 'Erfolge' });
  await expect(dlg.getByRole('button', { name: /^Hundert voll.*Gewöhnlich.*100 von 500/ })).toContainText('Neu');
  await expect(dlg.getByRole('button', { name: /^Grandios.*Noch offen.*0 von 1/ })).toBeVisible();
  // Nichts ragt seitlich heraus.
  expect(await dlg.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);

  await dlg.getByRole('button', { name: /^Treibjagd/ }).click();
  const detail = page.getByRole('dialog', { name: 'Treibjagd' });
  await expect(detail.getByRole('listitem')).toHaveCount(5);
  await detail.getByRole('button', { name: 'Zurück zur Sammlung' }).click();
  await dlg.getByRole('button', { name: 'Schließen' }).click();

  // Nach dem Neuladen zählt nichts doppelt, und in den anderen Spielen steht dieselbe Sammlung.
  await page.reload();
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Erfolge', exact: true }).click();
  await expect(dlg.getByRole('button', { name: /^Hundert voll.*100 von 500/ })).toBeVisible();
});
