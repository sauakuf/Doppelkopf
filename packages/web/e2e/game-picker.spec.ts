import { expect, test } from '@playwright/test';
import { freshStart } from './helpers';

test('Spiel wählen: am Computer drei Spiele nebeneinander, am Handy untereinander', async ({ page }, info) => {
  await freshStart(page);
  await page.getByRole('button', { name: 'Spiel wechseln' }).click();
  const games = page.getByRole('dialog', { name: 'Spiel wählen' }).getByRole('group', { name: 'Spiele' }).getByRole('button');
  await expect(games.first()).toBeVisible();
  const lefts = await games.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().left)));
  expect(new Set(lefts).size).toBe(info.project.name === 'handy' ? 1 : 3);
});
