import { type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Reiter „Einschätzung“ in der Statistik: erst selbst schätzen, dann das Ergebnis. */
const log = Array.from({ length: 14 }, (_, i) => ({ key: `k${i}`, at: 1e12 + i, cards: 12, choices: 9, same: 7, good: i % 3 ? 11 : 9, lost: 0.5 }));

const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
};
const fits = async (p: Page) => expect(await p.locator('.dialog').evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);

test('Eigene Spielstärke schätzen und mit den Spielen vergleichen', async ({ page }) => {
  await freshStart(page, {}, { 'doppelkopf.accuracy-log.v1': JSON.stringify(log) });
  const open = async () => {
    await page.getByRole('button', { name: 'Statistik', exact: true }).click();
    const dlg = page.getByRole('dialog', { name: 'Statistik' });
    await dlg.getByRole('button', { name: 'Einschätzung' }).click();
    return dlg;
  };
  const dlg = await open();
  await expect(dlg.getByRole('button', { name: 'Auswerten' })).toBeDisabled();
  await dlg.getByRole('button', { name: /^Meister/ }).click();
  await fits(page);
  await shot(page, 'schaetzen');
  await dlg.getByRole('button', { name: 'Auswerten' }).click();
  await expect(dlg.getByRole('heading', { name: /^Du spielst zwischen Geübt und (Könner|Meister)$/ })).toBeVisible();
  await expect(dlg.getByText('Mit mehr Spielen wird er kleiner')).toBeVisible();
  await fits(page);
  await shot(page, 'ergebnis');

  // Das Ergebnis bleibt nach dem Neuladen.
  await page.reload();
  await expect((await open()).getByText('Nach 20 weiteren Spielen')).toBeVisible();
});
