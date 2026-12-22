import { expect, test } from '@playwright/test';
import { freshStart, playUntil } from './helpers';

test.describe('Doppelkopf', () => {
  test('Startseite: Tisch mit vier Spielern und 12 Karten auf der Hand', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await freshStart(page);
    await expect(page.getByRole('region', { name: 'Spieltisch' })).toBeVisible();
    await expect(page.getByText('Spiel 1 von 16')).toBeVisible();
    await expect(page.locator('button.card')).toHaveCount(12);
    expect(errors).toEqual([]);
  });

  test('ein ganzes Spiel gegen drei Computer bis zur Abrechnung', async ({ page }) => {
    await freshStart(page);
    const result = page.getByRole('button', { name: 'Abrechnung zeigen' });
    await playUntil(page, () => result.isVisible());
    await result.click();
    await expect(page.getByText(/Weiter|Nächstes Spiel/).first()).toBeVisible();
  });

  test('nach dem Rundenende doch weiterspielen', async ({ page }) => {
    await freshStart(page);
    await page.getByLabel('Menü und Einstellungen').click();
    await page.getByRole('button', { name: 'Ich möchte aufhören' }).click();
    await page.getByRole('button', { name: /Nach diesem Spiel/ }).click();
    const toEnd = page.getByRole('button', { name: 'Zum Rundenende' });
    await playUntil(page, () => toEnd.isVisible());
    await toEnd.click();
    const end = page.getByRole('dialog', { name: 'Rundenende' });
    await expect(end).toBeVisible();
    await end.getByLabel('Weitere Runden').selectOption('2');
    await end.getByRole('button', { name: 'Doch weiterspielen' }).click();
    await expect(end).toBeHidden();
    await expect(page.locator('button.card')).toHaveCount(12);
    await expect(page.getByText(/Spiel [12] von (8|12)/)).toBeVisible();
  });

  test('Spielstand bleibt nach dem Neuladen erhalten', async ({ page }) => {
    await freshStart(page);
    await playUntil(page, async () => (await page.locator('button.card').count()) <= 10);
    const before = await page.locator('button.card').count();
    await page.reload();
    await expect(page.locator('button.card')).toHaveCount(before);
  });

  test('Zahnrad-Menü: Einstellungen und Online-Dialog öffnen sich', async ({ page }) => {
    await freshStart(page);
    await page.getByLabel('Menü und Einstellungen').click();
    await page.getByRole('button', { name: 'Online spielen' }).click();
    // Liegt gerade ein Vorbehalt an, ist das Vorbehalt-Feld ebenfalls ein Dialog.
    await expect(page.getByRole('dialog', { name: 'Online spielen' })).toBeVisible();
  });
});

test.describe('Einstellungen durchsuchen', () => {
  test('bei einem Tippfehler erscheint die ähnlichste Einstellung', async ({ page }) => {
    await freshStart(page);
    await page.getByLabel('Menü und Einstellungen').click();
    await page.getByRole('button', { name: 'Einstellungen', exact: true }).click();
    const dlg = page.getByRole('dialog', { name: 'Einstellungen' });
    const field = dlg.getByLabel('Einstellung suchen');
    await field.fill('Vibriren');
    await expect(dlg.getByRole('status')).toContainText('Das ist am ähnlichsten');
    await expect(dlg.getByRole('checkbox', { name: /Vibrieren, wenn du am Zug bist/ })).toBeVisible();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/suche-${test.info().project.name}.png` });
    await field.fill('Vibrieren');
    await expect(dlg.getByText('Das ist am ähnlichsten')).toHaveCount(0);
    await field.fill('xyzzy');
    await expect(dlg.getByRole('status')).toContainText('Nichts gefunden');
  });
});
