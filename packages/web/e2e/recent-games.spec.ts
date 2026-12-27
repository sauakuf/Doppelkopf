import { type Page, expect, test } from '@playwright/test';
import { fastBots, freshStart, playUntil } from './helpers';

const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
};
const fits = async (p: Page) => expect(await p.locator('.dialog').last().evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);

test('Letzte Spiele im Profil: Replay über dem Bericht, auf dem Hintergrund des Spiels', async ({ page }) => {
  await freshStart(page);
  const profile = page.getByRole('dialog', { name: 'Mein Profil' });
  const open = async () => {
    await page.getByLabel('Menü und Einstellungen').click();
    await page.getByRole('button', { name: 'Mein Profil' }).click();
    await page.getByRole('button', { name: 'Profil ansehen' }).click();
  };
  const recent = profile.getByRole('region', { name: 'Letzte Spiele' });
  await open();
  await expect(recent.getByText('Hier stehen deine nächsten Spiele')).toBeVisible();
  // Derselbe Hintergrund wie der Tisch dahinter.
  const background = (sel: string) => page.locator(sel).first().evaluate((e) => getComputedStyle(e).backgroundImage);
  expect(await background('.dialog')).toBe(await background('body'));
  await page.keyboard.press('Escape');

  await fastBots(page);
  const save = page.getByRole('button', { name: 'Blatt speichern' });
  const next = page.getByRole('button', { name: 'Nächste Runde' });
  // Ein geschmissenes Spiel zählt nicht: dann das nächste.
  await playUntil(page, async () => {
    // Erst auf die Abrechnung warten: Erscheint sie zwischen zwei Blicken, würde sonst ein gezähltes Spiel weggeklickt.
    if (!(await next.isVisible())) return false;
    if (await save.isVisible()) return true;
    await next.click();
    return false;
  });
  const points = await page.getByRole('dialog').locator('.big').innerText();
  // Nach dem Neuladen steht dieselbe Abrechnung da, das Spiel zählt trotzdem nur einmal.
  await page.reload();
  await expect(next).toBeVisible();
  await next.click();
  await open();
  await expect(recent.locator('.pf-game')).toHaveCount(1);
  await recent.scrollIntoViewIfNeeded();
  await fits(page);
  await shot(page, 'liste');
  // Die nächste Runde gehört zum selben Spiel; seine Runden stehen darin zum Aufklappen.
  await page.keyboard.press('Escape');
  await playUntil(page, async () => (await next.isVisible()) && ((await save.isVisible()) || (await next.click(), false)));
  await next.click();
  await open();
  const game = recent.getByRole('button', { name: /^Doppelkopf, 2 Runden/ });
  await expect(game).toBeVisible();
  await expect(recent.locator('.pf-game')).toHaveCount(1);
  await game.click();
  const rounds = recent.getByRole('list', { name: 'Runden' }).getByRole('button');
  await expect(rounds).toHaveCount(2);
  await rounds.last().scrollIntoViewIfNeeded();
  await fits(page);
  await shot(page, 'runden');
  await rounds.first().click();

  const report = page.getByRole('dialog').last();
  await expect(report.locator('.big')).toHaveText(points);
  const replay = report.getByRole('region', { name: 'Replay' });
  await expect(replay.getByText('Vor der ersten Karte')).toBeInViewport();
  expect((await replay.boundingBox())!.y).toBeLessThan((await report.locator('.big').boundingBox())!.y);
  await replay.getByRole('button', { name: 'Karte vor' }).click();
  await expect(replay.getByText('Stich 1, Karte 1 von 48')).toBeVisible();
  await replay.getByRole('button', { name: 'Stich vor' }).click();
  await expect(replay.getByText('Karte 4 von 48')).toBeVisible();
  await fits(page);
  await shot(page, 'spiel');
  await report.locator('.value').scrollIntoViewIfNeeded();
  await shot(page, 'spiel-bericht');
  // Escape schließt nur das Spiel, nicht das Profil darunter.
  await page.keyboard.press('Escape');
  await expect(replay).toHaveCount(0);
  await expect(recent).toBeVisible();
});
