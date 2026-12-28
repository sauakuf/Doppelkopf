import { expect, test } from '@playwright/test';
import { fastBots, freshStart, playUntil } from './helpers';

test('Erfolge: Einblendung, neue Karten am Rundenende und Sammlung', async ({ page }) => {
  // 99 Runden aus dem Jahresrückblick: Das nächste Spiel bringt „Hundert voll“.
  const games = Array.from({ length: 99 }, () => ({ s: 0, r: 1, k: 'normal', pts: [1, 1, -1, -1], re: [0, 1], win: 're' }));
  const year = [{ id: 'alt', t: '2026-12-01T18:00:00Z', names: ['Du', 'A', 'B', 'C'], me: 0, bots: [null, 'mittel', 'mittel', 'mittel'], rounds: 25, games, done: true }];
  await freshStart(page, {}, { 'doppelkopf.year.v1': JSON.stringify(year) });
  await fastBots(page);
  // Das erste Spiel ist auch das letzte: Danach steht am Rundenende der Knopf zu den neuen Karten.
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Ich möchte aufhören' }).click();
  await page.getByRole('button', { name: /Nach dieser Runde/ }).click();
  const toEnd = page.getByRole('button', { name: 'Zum Endstand' });
  await playUntil(page, () => toEnd.isVisible());
  await toEnd.click();
  const toast = page.locator('.ek-toast');
  await expect(toast).toContainText('Erfolg freigeschaltet');
  // Antippen öffnet den Erfolg groß, Schließen führt zurück zum Rundenende.
  await toast.click();
  const big = page.getByRole('dialog').filter({ has: page.getByRole('button', { name: 'Ganze Sammlung' }) });
  await expect(big.locator('.ek-detail .ek')).toHaveCount(1);
  await expect(toast).toBeHidden();
  await big.getByRole('button', { name: 'Schließen' }).click();
  await expect(big).toBeHidden();
  const results = page.getByRole('dialog', { name: 'Endstand' });
  await expect(results).toBeVisible();
  // Weiter wie jemand, der nicht getippt hat: Die Karte ist noch neu.
  await page.evaluate(() => {
    const key = 'doppelkopf.erfolge.v1';
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), unseen: ['hundert'] }));
  });
  await page.reload();
  await results.getByRole('button', { name: /neue Erfolge ansehen|Neuen Erfolg ansehen/ }).click();
  const fresh = page.getByRole('dialog', { name: /^Neuer? Erfolge?$/ });
  await expect(fresh.getByRole('listitem').filter({ hasText: 'Hundert voll' })).toContainText('Gewöhnlich');
  await expect(toast).toBeHidden();
  await fresh.getByRole('button', { name: 'Ganze Sammlung' }).click();

  const dlg = page.getByRole('dialog', { name: 'Erfolge' });
  await expect(dlg.getByRole('button', { name: /^Hundert voll.*Gewöhnlich.*100 von 500/ })).toBeVisible();
  await expect(dlg.getByRole('region', { name: 'Versteckt' }).getByText('???').first()).toBeVisible();
  await expect(dlg.getByRole('button', { name: /^Grandios.*Noch offen.*0 von 1/ })).toBeVisible();
  // Nichts ragt seitlich heraus.
  expect(await dlg.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);

  await dlg.getByRole('button', { name: /^Treibjagd/ }).click();
  const detail = page.getByRole('dialog', { name: 'Treibjagd' });
  await expect(detail.getByRole('listitem')).toHaveCount(5);
  await detail.getByRole('button', { name: 'Zurück zur Sammlung' }).click();
  await dlg.getByRole('button', { name: 'Schließen' }).click();

  // Nach dem Neuladen zählt nichts doppelt, und angesehene Karten sind nicht mehr neu.
  await page.reload();
  await expect(page.getByRole('dialog', { name: 'Endstand' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Erfolge? ansehen/ })).toHaveCount(0);
  const rounds = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('doppelkopf.erfolge.v1')!).data.counts as Record<string, { runden: number }>).reduce((a, c) => a + c.runden, 0));
  expect(rounds).toBe(100);
});

test('Erfolge: Ein Tipp bleibt an der Partie vermerkt, ein neues Spiel mitten in der Runde beendet den Lauf', async ({ page }) => {
  const erfolge = { owner: null, dev: 'geraet', data: { counts: {}, best: {}, sets: {}, got: {} }, parties: {}, run: 3, unseen: [] };
  await freshStart(page, { tips: true }, { 'doppelkopf.erfolge.v1': JSON.stringify(erfolge) });
  await fastBots(page);
  const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('doppelkopf.erfolge.v1')!) as { run: number; parties: Record<string, { n: number; foe?: number; helped?: boolean }> });
  const tip = page.getByRole('button', { name: '💡 Tipp' });
  await playUntil(page, () => tip.isVisible());
  expect(Object.values((await state()).parties)).toEqual([{ n: 0, foe: 0 }]);
  await tip.click();
  await expect.poll(async () => Object.values((await state()).parties)).toEqual([{ n: 0, foe: 0, helped: true }]);
  expect((await state()).run).toBe(3);
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Neues Spiel' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /starten|Los|geben/i }).first().click();
  await expect.poll(async () => (await state()).run).toBe(0);
});
