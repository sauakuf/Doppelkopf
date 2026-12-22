import { expect, test } from '@playwright/test';
import { fastBots, freshStart, playUntil } from './helpers';

const REPORT = ['Punkte\tSolo\tTill\tAnna\tBen\tCleo', '2\tGesund\t2\t2\t-2\t-2', '3\tDamensolo\t11\t-1\t-5\t-5', '1\tHochzeit\t12\t-2\t-6\t-4', '2\tBubensolo\t14\t-8\t-4\t-2', '8\t\t14\t-8\t-4\t-2', ''].join('\n');

test('Jahresrückblick: jedes Spiel zählt, ältere Spielberichte lassen sich einlesen', async ({ page }) => {
  await freshStart(page);
  await fastBots(page);
  const next = page.getByRole('button', { name: 'Nächstes Spiel' });
  await playUntil(page, () => next.isVisible());
  await next.click();
  await page.getByRole('button', { name: 'Statistik' }).click();
  const dlg = page.getByRole('dialog', { name: 'Statistik' });
  await dlg.getByRole('button', { name: 'Jahresrückblick' }).click();
  await expect(dlg.getByText(/Grundlage: 1 Partie/)).toBeVisible();

  await dlg.getByText('Ältere Spielberichte einlesen').click();
  await dlg.getByLabel('Dateien (.txt)').setInputFiles([
    { name: 'Spielbericht-2025_03_01-20_00_00-Internet.txt', mimeType: 'text/plain', buffer: Buffer.from(REPORT) },
    { name: 'Einkauf.txt', mimeType: 'text/plain', buffer: Buffer.from('Milch') },
  ]);
  await expect(dlg.getByText('Kein Spielbericht: Einkauf.txt')).toBeVisible();
  await dlg.getByRole('combobox', { name: /^Wer davon/ }).selectOption('Till');
  await dlg.getByRole('button', { name: '1 Bericht übernehmen' }).click();
  await expect(dlg.getByText('1 Bericht übernommen.')).toBeVisible();
  await dlg.getByRole('combobox', { name: /^Jahr/ }).selectOption('2025');
  await expect(dlg.getByRole('row', { name: /^Damensolo/ })).toContainText('1 (100 %)');
  await expect(dlg.getByRole('row', { name: /^Du und Anna/ })).toBeVisible();
  // Nichts ragt seitlich heraus.
  expect(await dlg.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);
});
