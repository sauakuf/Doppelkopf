import { type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Chat an der oberen linken Ecke größer ziehen: nur neben dem Tisch, nichts wird verdeckt, die Größe bleibt gemerkt. */
const box = async (page: Page, sel: string) => (await page.locator(sel).boundingBox())!;

async function dragCorner(page: Page, dx: number, dy: number) {
  const g = await box(page, '.chat-grip');
  const x = g.x + 10;
  const y = g.y + 10;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
}

test('Chat größer ziehen', async ({ page, isMobile }) => {
  await freshStart(page);
  await expect(page.locator('.chat')).toBeVisible();
  const grip = page.locator('.chat-grip');
  if (isMobile) {
    // Unter dem Tisch hat der Chat schon die volle Breite.
    await expect(grip).toBeHidden();
    return;
  }
  const before = await box(page, '.chat');
  expect(before.width).toBe(270);
  await dragCorner(page, -120, -60);
  const big = await box(page, '.chat');
  expect(Math.abs(big.width - before.width - 120)).toBeLessThanOrEqual(1);
  expect(Math.abs(big.height - before.height - 60)).toBeLessThanOrEqual(1);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/chat-groesser.png` });
  const table = await box(page, '.table');
  expect(table.x + table.width).toBeLessThanOrEqual(big.x);

  await page.reload();
  await expect(page.locator('.chat')).toBeVisible();
  expect(await box(page, '.chat')).toEqual(big);

  // Weit über den Platz hinaus: Der Tisch behält seine Breite, der Punktestand bleibt frei, nichts scrollt.
  await dragCorner(page, -900, -900);
  const max = await box(page, '.chat');
  expect((await box(page, '.table')).width).toBeGreaterThanOrEqual(679);
  const scores = await box(page, '.scores');
  expect(scores.y + scores.height).toBeLessThanOrEqual(max.y);
  expect(await page.locator('.sidecol').evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/chat-max.png` });

  // Die Pfeiltasten ändern die Größe auch, Doppelklick stellt sie zurück.
  await grip.focus();
  await page.keyboard.press('ArrowRight');
  expect(Math.abs((await box(page, '.chat')).width - max.width + 24)).toBeLessThanOrEqual(1);
  await grip.dblclick();
  expect(await box(page, '.chat')).toEqual(before);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/chat-normal.png` });

  // Kleiner als normal geht nicht.
  await dragCorner(page, 80, 80);
  const small = await box(page, '.chat');
  expect(small.width).toBe(before.width);
  expect(Math.abs(small.height - before.height)).toBeLessThanOrEqual(1);
});
