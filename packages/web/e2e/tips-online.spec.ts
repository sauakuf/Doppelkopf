import { expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Online erlaubt der Tisch Tipps, die eigene Einstellung ist aus: Der Knopf bleibt und erklärt, warum kein Tipp kommt. */
test('Tipp-Knopf am Online-Tisch bei ausgeschalteter Einstellung', async ({ page }) => {
  test.setTimeout(60_000);
  await freshStart(page, { tips: false });
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Mit anderen spielen' }).click();
  await page.getByRole('button', { name: 'Online spielen' }).click();
  const dlg = page.getByRole('dialog', { name: /online spielen/i });
  await dlg.getByLabel('Dein Name').fill('Till');
  await dlg.getByRole('button', { name: /Über eigenen Server/ }).click();
  await dlg.getByLabel('Serveradresse').fill('http://127.0.0.1:8799');
  await dlg.getByRole('button', { name: /Der Server \(geheim\)/ }).click();
  await dlg.getByRole('button', { name: 'Tisch eröffnen' }).click();
  await page.locator('.lobby-player').getByLabel('Tipps').check();
  await page.getByRole('button', { name: 'Spiel starten' }).click();
  await page.getByRole('button', { name: 'Los geht’s' }).click();

  const tip = page.getByRole('button', { name: '💡 Tipp' });
  const gesund = page.getByRole('button', { name: 'Gesund', exact: true });
  // Bietet ein Computer eine Armut an, wird abgelehnt.
  const decline = page.getByRole('button', { name: 'Ablehnen', exact: true });
  await expect(async () => {
    for (const b of [gesund, decline]) if (await b.isVisible()) await b.click({ timeout: 1000 });
    await expect(tip).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 40_000 });
  await expect(page.getByRole('button', { name: 'Immer' })).toHaveCount(0);
  await tip.click();
  await expect(page.getByText('Tipps sind in deinen Einstellungen ausgeschaltet.')).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/tipp-aus-${test.info().project.name}.png` });

  await page.getByRole('button', { name: 'Einschalten' }).click();
  await expect(page.getByText('Tipps sind in deinen Einstellungen ausgeschaltet.')).toHaveCount(0);
  await tip.click();
  await expect(page.locator('.tipbar')).toContainText('Tipp: ', { timeout: 20_000 });
});
