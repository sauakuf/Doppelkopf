import { type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Mit SHOTS=Ordner entstehen Bildschirmfotos (zum Anschauen, nicht Teil der Prüfung). */
const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-dog-vorschau-${name}.png` });
};

test('Dog: Zugvorschau nach dem Antippen einer Karte, gezogen wird erst mit dem zweiten Tipp', async ({ page }) => {
  await freshStart(page, {}, { 'dog.rules.v1': '1', 'doppelkopf.game.v1': 'dog', 'dog.setup.v1': JSON.stringify({ seats: 4, level: 'mittel', teams: true }) });
  await page.getByRole('button', { name: 'Austeilen' }).click();
  await expect(page.locator('.dog-hand .card.playable').first()).toBeVisible();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const pawns = () => page.evaluate(() => JSON.parse(localStorage.getItem('dog.table.v1')!).pawns);
  const names: string[] = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('dog.table.v1')!);
    Object.assign(s, { phase: 'play', turn: 0, gives: [null, null, null, null] });
    s.pawns = [[5, 22, -1, -1], [13, 40, -1, -1], [-1, -1, -1, -1], [27, 48, -1, -1]];
    s.hands[0] = ['herz-8', 'herz-7', 'kreuz-A', 'karo-4'];
    localStorage.setItem('dog.table.v1', JSON.stringify(s));
    return s.players.map((p: { name: string }) => p.name);
  });
  await page.reload();
  const card = (name: string) => page.locator('.dog-hand').getByRole('button', { name, exact: true }).click();
  const status = page.locator('.me .status');
  const before = await pawns();

  await page.getByRole('button', { name: 'Tipp' }).click();
  await expect(page.locator('.tipbar [role=status]')).toContainText('heim.');
  await expect(page.locator('.dog-hits > g')).not.toHaveCount(0);
  await shot(page, 'tipp');

  await card('8');
  await expect(page.locator('.dog-spot')).toHaveCount(2);
  await expect(page.locator('.dog-hits > g')).toHaveCount(1);
  await expect(status).toHaveText(`Welche Figur? Treffer möglich: ${names[1]}.`);
  await expect(page.locator(`.dog-pawn.can[aria-label*="8 vor, schickt ${names[1]} heim"]`)).toHaveCount(1);
  await shot(page, '8');
  await card('1/11');
  await expect(page.locator('.dog-spot')).toHaveCount(5);
  await shot(page, '1-11');
  await card('7');
  await expect(page.locator('.dog-spot')).toHaveCount(0);
  await expect(page.locator('.dog-hits > g')).toHaveCount(1);
  await shot(page, '7');

  // Auf dem Landefeld steht schon eine Figur, der Tipp darauf zählt trotzdem. Ein Landefeld wählt nur die Figur, erst der zweite Tipp zieht.
  await card('8');
  await page.locator('.dog-spot').first().click({ force: true });
  await expect(page.locator('.dog-pawn.picked')).toHaveCount(1);
  await expect(status).toHaveText(`Wohin? Treffer: ${names[1]}.`);
  expect(await pawns()).toEqual(before);
  await shot(page, '8-figur');
  await page.locator('.dog-target').click();
  await expect.poll(async () => (await pawns())[1][0]).toBe(-1);
  expect((await pawns())[0][0]).toBe(13);
});
