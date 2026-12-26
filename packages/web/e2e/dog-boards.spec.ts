import { expect, test } from '@playwright/test';
import { freshStart } from './helpers';

test('Dog: Brett und Murmeln in den Einstellungen wählen, bleibt nach dem Neuladen', async ({ page }) => {
  await freshStart(page, {}, { 'dog.rules.v1': '1', 'doppelkopf.game.v1': 'dog', 'dog.setup.v1': JSON.stringify({ seats: 6, level: 'mittel', teams: true }) });
  await page.getByRole('button', { name: 'Austeilen' }).click();
  const board = page.locator('.dog-board');
  const lane = () => page.locator('.dog-lane').evaluate((e) => getComputedStyle(e).fill);
  await expect(board).toHaveAttribute('data-board', 'holz');
  await expect(page.locator('.dog-marble-light')).toHaveCount(0);
  const seen = new Set([await lane()]);
  for (const [name, id] of [['Mondnacht', 'mondnacht'], ['Wiese', 'wiese'], ['Strand', 'strand']] as const) {
    await page.locator('.gear summary').click();
    await page.locator('.gear-pop').getByRole('button', { name: 'Einstellungen', exact: true }).click();
    await page.getByRole('group', { name: 'Brett', exact: true }).getByRole('button', { name }).click();
    if (id === 'wiese') await page.getByRole('group', { name: 'Spielsteine' }).getByRole('button', { name: 'Murmeln' }).click();
    if (process.env.SHOTS && id === 'strand') await page.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-einstellungen.png` });
    await page.getByRole('button', { name: 'Fertig' }).click();
    await expect(board).toHaveAttribute('data-board', id);
    seen.add(await lane());
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${id}.png` });
  }
  expect(seen.size).toBe(4);
  await page.reload();
  await expect(board).toHaveAttribute('data-board', 'strand');
  await expect(page.locator('.dog-pawn .dog-marble-light')).toHaveCount(24);
});
