import { expect, test } from '@playwright/test';
import { freshStart } from './helpers';

const storage = { 'dog.rules.v1': '1', 'doppelkopf.game.v1': 'dog', 'skat.prefs.v1': JSON.stringify({ tempo: 'schnell' }) };

test('Dog: eigene Karten auf der Hand und in den Regeln, in den Einstellungen umschaltbar auf Hunde und französisches Blatt', async ({ page }) => {
  await freshStart(page, {}, storage);
  await page.getByRole('button', { name: 'Austeilen' }).click();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('dog.table.v1')!);
    Object.assign(s, { phase: 'play', turn: 0, gives: s.gives.map(() => null) });
    s.hands[0] = ['joker-1', 'herz-7', 'kreuz-A', 'karo-4', 'pik-B', 'herz-8'];
    localStorage.setItem('dog.table.v1', JSON.stringify(s));
  });
  await page.reload();
  const seven = page.locator('.dog-hand').getByRole('button', { name: '7', exact: true }).locator('img');
  await expect(seven).toHaveAttribute('src', /^data:image\/svg/);
  await expect.poll(() => seven.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  const menu = async (name: string, group?: string) => {
    await page.locator('.gear summary').click();
    if (group) await page.locator('.gear-pop').getByRole('button', { name: group, exact: true }).click();
    await page.locator('.gear-pop').getByRole('button', { name, exact: true }).click();
  };
  await menu('Regeln lernen', 'Üben');
  await expect(page.locator('.dog-cards img')).toHaveCount(8);
  await page.getByRole('button', { name: 'Alles klar' }).click();
  await menu('Einstellungen');
  const deck = page.getByRole('group', { name: 'Blatt', exact: true });
  await expect(deck.getByRole('button', { name: 'Aktionskarten' })).toHaveAttribute('aria-pressed', 'true');
  const action = await seven.getAttribute('src');
  await deck.getByRole('button', { name: 'Hunde' }).click();
  await expect(seven).not.toHaveAttribute('src', action!);
  await expect(seven).toHaveAttribute('src', /^data:image\/svg/);
  await deck.getByRole('button', { name: 'Französisch' }).click();
  await expect(seven).toHaveAttribute('src', /herz-7-1\.webp$/);
});

test('Dog: Zeichen auf den Figuren nur in den Farbprofilen für Farbenblinde und Kontrast', async ({ page }) => {
  await freshStart(page, {}, storage);
  await page.getByRole('button', { name: 'Austeilen' }).click();
  const mark = page.locator('.dog-pawn .dog-pawn-mark').first();
  await expect(mark).toBeHidden();
  for (const profile of ['farbenblind', 'kontrast']) {
    await page.evaluate((p) => (document.documentElement.dataset.profile = p), profile);
    await expect(mark).toBeVisible();
  }
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-dog-zeichen.png` });
});
