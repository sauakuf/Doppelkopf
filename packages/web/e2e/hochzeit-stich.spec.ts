import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Wie in `schweine.json`, aber du hast beide Kreuz Damen und bist mit dem Melden dran; zwei Computer haben schon gemeldet. */
const table = (second: object) => {
  const t = JSON.parse(readFileSync(new URL('./fixtures/schweine.json', import.meta.url), 'utf8'));
  const swap = (seat: number, from: string, to: string) => (t.initialHands[seat][t.initialHands[seat].indexOf(from)] = to);
  swap(1, 'kreuz-D-2', 'pik-D-1');
  swap(2, 'pik-D-1', 'kreuz-D-2');
  t.actions = t.actions.slice(0, 2);
  t.actions[1].reservation = second;
  return JSON.stringify(t);
};

test('Hochzeit: Nach dem Findungsstich wird erst gefragt, wenn sie gespielt wird', async ({ page }, info) => {
  await freshStart(page, {}, { 'doppelkopf.table.v1': table({ type: 'gesund' }) });
  await page.getByRole('dialog', { name: 'Vorbehalt' }).getByRole('button', { name: 'Hochzeit', exact: true }).click();
  const ask = page.getByRole('dialog', { name: 'Hochzeit' });
  await expect(ask).toBeVisible();
  await expect(page.locator('.res-summary')).toBeHidden();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/frage-${info.project.name}.png` });
  await ask.getByRole('button', { name: 'einen Fehlstich' }).click();
  await expect(ask).toBeHidden();
  await expect(page.locator('.res-summary')).toContainText('Hochzeit · Fehlstich');
});

test('Hochzeit überstimmt: keine Frage nach dem Findungsstich', async ({ page }) => {
  await freshStart(page, {}, { 'doppelkopf.table.v1': table({ type: 'solo', kind: 'damen' }) });
  await page.getByRole('dialog', { name: 'Vorbehalt' }).getByRole('button', { name: 'Hochzeit', exact: true }).click();
  await expect(page.locator('.res-summary')).toContainText('Damensolo');
  await expect(page.getByRole('dialog', { name: 'Hochzeit' })).toHaveCount(0);
});
