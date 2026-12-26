import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { fastBots, freshStart, playUntil } from './helpers';

/** Spielstand am Rundenende. */
const TABLE = readFileSync(new URL('./fixtures/evening.json', import.meta.url), 'utf8');

test('Rundenende: Einstellungen, Blatt des Tages, andere Spielarten und Spiel wechseln', async ({ page }) => {
  await freshStart(page, {}, { 'doppelkopf.table.v1': TABLE });
  const end = page.getByRole('dialog', { name: 'Rundenende' });
  const other = end.getByRole('region', { name: 'Etwas anderes spielen' });
  const dialog = (name: string) => page.getByRole('dialog', { name, exact: true });

  // Jeder Dialog liegt über dem Rundenende und führt dorthin zurück.
  await other.getByRole('button', { name: 'Einstellungen' }).click();
  await dialog('Einstellungen').getByRole('combobox', { name: /^Tempo/ }).selectOption('schnell');
  await page.keyboard.press('Escape');
  await expect(dialog('Einstellungen')).toBeHidden();
  for (const name of ['Online spielen', 'Lernen und üben']) {
    await other.getByRole('button', { name }).click();
    await expect(dialog(name)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(name)).toBeHidden();
  }
  await expect(end).toBeVisible();

  await other.getByRole('button', { name: 'Blatt des Tages' }).click();
  await expect(dialog('Blatt des Tages')).toBeVisible();
  await expect(end).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(end).toBeVisible();

  await other.getByRole('button', { name: 'Spiel wechseln' }).click();
  await dialog('Spiel wählen').getByRole('button', { name: /^Schafkopf/ }).click();
  await expect(page.getByRole('heading', { name: 'Schafkopf', level: 1 })).toBeVisible();
  await expect(end).toBeHidden();
});

test('Abrechnung mitten in der Runde: Blatt des Tages ansehen und zur selben Abrechnung zurück', async ({ page }) => {
  await freshStart(page);
  await fastBots(page);
  const next = page.getByRole('button', { name: 'Nächstes Spiel' });
  await playUntil(page, () => next.isVisible());
  const daily = page.getByRole('button', { name: 'Blatt des Tages' });
  await expect(daily).toBeHidden();
  await page.getByText('Etwas anderes spielen').click();
  await daily.click();
  await expect(page.getByRole('dialog', { name: 'Blatt des Tages' })).toBeVisible();
  await expect(next).toBeHidden();
  await page.keyboard.press('Escape');
  await next.click();
  await expect(page.getByText(/Spiel 2 von/)).toBeVisible();
});
