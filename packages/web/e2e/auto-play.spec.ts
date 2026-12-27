import { expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Einstellung „Karte von selbst legen, wenn nur eine passt“: einschalten, Spanne wählen, und die Karte fällt ohne Klick. */
test('legt die einzige spielbare Karte von selbst', async ({ page }) => {
  await freshStart(page, {}, { 'doppelkopf.game.v1': 'doppelkopf' });
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Einstellungen', exact: true }).click();
  const dlg = page.getByRole('dialog', { name: 'Einstellungen' });
  await dlg.locator('.acc-head', { hasText: 'Bedienung' }).click();
  const from = dlg.getByRole('combobox', { name: 'Wartezeit von' });
  const to = dlg.getByRole('combobox', { name: 'Wartezeit bis' });
  await expect(from).toBeDisabled();
  await expect(from).toHaveValue('3');
  await expect(to).toHaveValue('17');
  await dlg.getByRole('checkbox', { name: /^Karte von selbst legen/ }).check();
  if (process.env.SHOTS) {
    await from.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}.png` });
  }
  await to.selectOption('2');
  await expect(from).toHaveValue('1');
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();

  const hand = page.locator('.hands button.card');
  const playable = page.locator('.hands button.card.playable');
  // Bis zum ersten Zug ohne Auswahl selbst legen; das kommt in jedem Spiel vor der letzten Karte vor, sonst im nächsten.
  await expect(async () => {
    for (const name of ['Gesund', 'Ablehnen', 'Abrechnung zeigen', 'Nächstes Spiel']) {
      const b = page.getByRole('button', { name, exact: true });
      if (await b.isVisible()) await b.click({ timeout: 1000 });
    }
    const [n, cards] = [await playable.count(), await hand.count()];
    if (n > 1) {
      await playable.first().focus({ timeout: 1000 });
      await page.keyboard.press('Enter');
    }
    expect(n === 1 && cards > 1).toBe(true);
    await expect(hand).toHaveCount(cards - 1, { timeout: 5000 });
  }).toPass({ intervals: [150], timeout: 150_000 });
});
