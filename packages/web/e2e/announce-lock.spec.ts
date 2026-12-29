import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Wie in `schweine.json`, aber noch ohne gespielte Karte: So sind alle Ansagen noch möglich. */
const TISCH = (() => {
  const t = JSON.parse(readFileSync(new URL('./fixtures/schweine.json', import.meta.url), 'utf8'));
  t.actions = t.actions.filter((a: { type: string }) => a.type === 'declare');
  return JSON.stringify(t);
})();

test('Nach einer Ansage sind Karten und weitere Ansagen gleich lange gesperrt', async ({ page }) => {
  await freshStart(page, { announceMode: 'zeile', blockSeconds: 3 }, { 'doppelkopf.table.v1': TISCH });
  const ann = page.locator('.announce .ann').first();
  await expect(ann).toBeEnabled();
  await ann.click();
  await expect(page.locator('p.blocked')).toBeVisible();
  await expect(ann).toBeDisabled();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/sperre-${test.info().project.name}.png` });
  await expect(page.locator('p.blocked')).toBeHidden();
  await expect(ann).toBeEnabled();
});

test('Die Sperre für weitere Ansagen lässt sich abschalten, die Karten bleiben gesperrt', async ({ page }) => {
  await freshStart(page, { announceMode: 'zeile', blockSeconds: 3 }, { 'doppelkopf.table.v1': TISCH });
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Einstellungen', exact: true }).click();
  const dlg = page.getByRole('dialog', { name: 'Einstellungen' });
  await dlg.getByRole('searchbox').fill('sperre');
  const box = dlg.getByLabel('So lange auch keine weiteren An- und Absagen zulassen');
  await expect(box).toBeChecked();
  if (process.env.SHOTS) await box.scrollIntoViewIfNeeded().then(() => page.screenshot({ path: `${process.env.SHOTS}/einstellung-${test.info().project.name}.png` }));
  await box.uncheck();
  await page.keyboard.press('Escape');
  if (await dlg.isVisible()) await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  const ann = page.locator('.announce .ann').first();
  await ann.click();
  await expect(page.locator('p.blocked')).toBeVisible();
  await expect(ann).toBeEnabled();
});
