import { expect, test } from '@playwright/test';
import { freshStart } from './helpers';

test('Dog: ein Sieg steht in der Statistik und im Profil', async ({ page }) => {
  await freshStart(page, {}, { 'dog.rules.v1': '1', 'doppelkopf.game.v1': 'dog', 'skat.prefs.v1': JSON.stringify({ tempo: 'schnell' }), 'dog.setup.v1': JSON.stringify({ seats: 4, level: 'mittel', teams: false }) });
  await page.getByRole('button', { name: 'Austeilen' }).click();
  await expect(page.locator('.dog-hand .card')).toHaveCount(6);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  // Ein Brett kurz vor dem Ende: Mit der 3 kommt die letzte Figur ins Ziel.
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('dog.table.v1')!);
    s.pawns[0] = [67, 66, 65, 62, -1];
    Object.assign(s, { phase: 'play', turn: 0, gives: s.gives.map(() => null) });
    s.hands[0] = ['herz-3'];
    localStorage.setItem('dog.table.v1', JSON.stringify(s));
  });
  await page.reload();
  await page.locator('.dog-hand .card').click();
  await page.locator('.dog-pawn.can').last().click();
  await page.locator('.dog-target[aria-label*="ins Ziel"]').click();
  await expect(page.getByText('Du gewinnst!').first()).toBeVisible();
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Mein Profil' }).click();
  await page.getByRole('button', { name: 'Statistik', exact: true }).click();
  const stats = page.getByRole('dialog', { name: 'Dog-Statistik' });
  await expect(stats.locator('tr.mine')).toContainText('1 (100 %)');
  await expect(stats.locator('.dog-sizes')).toContainText('Zu viert');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-dog-statistik.png` });
  await stats.getByRole('button', { name: 'Schließen' }).last().click();
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Mein Profil' }).click();
  await page.getByRole('button', { name: 'Profil ansehen' }).click();
  await expect(page.locator('.pf').first()).toContainText('Dog');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-dog-profil.png` });
});
