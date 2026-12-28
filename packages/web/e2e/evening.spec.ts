import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Spielstand am Rundenende: eine Runde zu viert, vier Spiele. */
const TABLE = readFileSync(new URL('./fixtures/evening.json', import.meta.url), 'utf8');

test('Rückblick auf den Abend: Kurve, Wendepunkte mit Replay und ein Titel für jeden', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Am Computer steht das alles gleich am Rundenende.');
  await freshStart(page, {}, { 'doppelkopf.table.v1': TABLE });
  await page.getByRole('button', { name: /^Rückblick auf den Abend/ }).click();
  const dlg = page.getByRole('dialog', { name: 'Rückblick auf den Abend' });
  await expect(dlg.locator('.titles li')).toHaveCount(4);
  // Nichts ragt seitlich heraus.
  expect(await dlg.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);
  const turns = dlg.getByRole('button', { name: /Replay ansehen/ });
  await expect(turns).toHaveCount(2);
  await turns.last().click();
  await expect(page.getByRole('dialog', { name: 'Replay' })).toBeVisible();
  await page.getByRole('button', { name: 'Zurück zum Rückblick' }).click();
  await expect(turns.last()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  await expect(page.getByRole('dialog', { name: 'Endstand' })).toBeVisible();
});

test('Rundenende am Computer: alle Spiele quer, Replay und Speichern', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Auf dem Handy bleibt die schmale Übersicht.');
  await freshStart(page, {}, { 'doppelkopf.table.v1': TABLE });
  const end = page.getByRole('dialog', { name: 'Endstand' });
  await expect(end.getByRole('region', { name: 'Endstand' }).getByRole('listitem')).toHaveCount(4);
  await expect(end.getByRole('button', { name: /^Rückblick/ })).toHaveCount(0);
  expect(await end.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);
  const games = end.getByRole('button', { name: /^Runde \d+: .*Replay ansehen$/ });
  await expect(games).toHaveCount(4);
  await games.last().click();
  await expect(page.getByRole('dialog', { name: 'Replay' })).toBeVisible();
  await page.getByRole('button', { name: 'Zurück zum Endstand' }).click();
  await expect(games.last()).toBeFocused();

  await end.getByRole('button', { name: 'Speichern als …' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('dialog', { name: 'Speichern als' }).getByRole('button', { name: 'Tabelle (CSV) herunterladen' }).click();
  expect((await download).suggestedFilename()).toMatch(/^doppelkopf-runde-.*\.csv$/);
  await page.keyboard.press('Escape');
  await expect(end).toBeVisible();
});

test('Schlagzeile des Abends als Bild: Vorschau, teilen und speichern', async ({ page, isMobile }) => {
  // Teilen-Menü nachstellen: Der Test-Browser hat keins, das Bild soll aber dort ankommen.
  await page.addInitScript(() => {
    const w = window as unknown as { shared: { name: string; type: string; size: number }[] };
    w.shared = [];
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async ({ files }: { files: File[] }) => {
        if (!navigator.userActivation.isActive) throw new Error('ohne Tippen');
        w.shared.push(...files.map(({ name, type, size }) => ({ name, type, size })));
      },
    });
  });
  await freshStart(page, {}, { 'doppelkopf.table.v1': TABLE });
  if (isMobile) await page.getByRole('button', { name: /^Rückblick auf den Abend/ }).click();
  await page.getByRole('button', { name: 'Schlagzeile als Bild' }).click();
  const dlg = page.getByRole('dialog', { name: 'Schlagzeile des Abends' });
  const img = dlg.getByRole('img');
  await expect(img).toBeVisible();
  const [w, h] = await img.evaluate(async (i: HTMLImageElement) => (await i.decode(), [i.naturalWidth, i.naturalHeight]));
  expect(w).toBe(1080);
  expect(h).toBeGreaterThanOrEqual(1350);
  // Das Bild geht an andere: Dort steht niemand als „Du“ oder „Ich“.
  await expect(img).toHaveAttribute('alt', /Spieler 1 \+7/);
  await expect(img).not.toHaveAttribute('alt', /\b(Du|Ich)\b/);
  expect(await dlg.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);

  await dlg.getByRole('button', { name: 'Bild teilen' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { shared: unknown[] }).shared.length)).toBe(1);
  const shared = await page.evaluate(() => (window as unknown as { shared: { name: string; type: string; size: number }[] }).shared[0]!);
  expect(shared).toMatchObject({ type: 'image/png', name: expect.stringMatching(/^doppelkopf-schlagzeile-\d{4}-\d\d-\d\d\.png$/) });
  expect(shared.size).toBeGreaterThan(20_000);

  const download = page.waitForEvent('download');
  await dlg.getByRole('button', { name: 'Bild speichern' }).click();
  expect((await download).suggestedFilename()).toBe(shared.name);

  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Schlagzeile als Bild' })).toBeFocused();
});
