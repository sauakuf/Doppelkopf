import { expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Mit SHOTS=Ordner entstehen Bildschirmfotos (zum Anschauen, nicht Teil der Prüfung). */
test('Dog mit eigenen Hausregeln: zwei Figuren, eine steht draußen, ohne Weitergeben, als Regelset gespeichert', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name: string) => {
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-dog-${name}.png` });
  };
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await freshStart(page, {}, { 'dog.rules.v1': '1', 'doppelkopf.game.v1': 'dog', 'skat.prefs.v1': JSON.stringify({ tempo: 'schnell' }) });
  const setup = page.getByRole('dialog', { name: 'Neue Partie Dog' });
  await setup.getByLabel('Figuren ins Ziel').selectOption('2');
  await setup.getByLabel(/Eine Figur steht schon auf dem Start/).check();
  await setup.getByLabel(/eine Karte weitergeben/).uncheck();
  await setup.getByRole('button', { name: 'Als eigene Regeln speichern' }).click();
  await setup.getByLabel('Name des Regelsets').fill('Kurzes Dog');
  await setup.getByRole('button', { name: 'Speichern' }).click();
  await expect(setup.getByRole('button', { name: 'Kurzes Dog', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await shot('hausregeln');
  expect(await wide()).toBeLessThanOrEqual(0);
  // Zurück auf vier, dann das Set wieder holen.
  await setup.getByLabel('Figuren ins Ziel').selectOption('4');
  await setup.getByRole('button', { name: 'Kurzes Dog', exact: true }).click();
  await expect(setup.getByLabel('Figuren ins Ziel')).toHaveValue('2');
  await setup.getByRole('button', { name: 'Austeilen' }).click();
  await expect(page.locator('.dog-pawn')).toHaveCount(8);
  await expect(page.locator('.dog-cell.goal')).toHaveCount(8);
  await expect(page.locator('.dog-players')).toContainText('0/2');
  await expect(page.getByRole('button', { name: / weitergeben$/ })).toHaveCount(0);
  expect(await wide()).toBeLessThanOrEqual(0);
  await shot('kurzes-brett');
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Üben', exact: true }).click();
  await page.getByRole('button', { name: 'Regeln lernen' }).click();
  const rules = page.getByRole('dialog', { name: 'So geht Dog' });
  await expect(rules).toContainText('Bring deine zwei Figuren und die deines Partners');
  await expect(rules).not.toContainText('gibt jeder eine Karte verdeckt');
  expect(errors).toEqual([]);
});
