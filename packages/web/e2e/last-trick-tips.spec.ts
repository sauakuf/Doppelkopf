import { expect, test } from '@playwright/test';
import { freshStart, playUntil } from './helpers';

/** Mit Tipps ist die Leiste über der Hand voller: „Letzten Stich ansehen“ darf trotzdem nicht unter dem eigenen Namensschild liegen. */
test('„Letzten Stich ansehen“ bleibt mit Tipps frei', async ({ page }) => {
  await freshStart(page, { tips: true });
  const start = page.getByRole('button', { name: 'Spiel starten' });
  if (await start.isVisible().catch(() => false)) await start.click();
  const peek = page.getByRole('button', { name: 'Letzten Stich ansehen' });
  const tip = page.getByRole('button', { name: '💡 Tipp' });
  await playUntil(page, async () => (await peek.isVisible()) && (await tip.isVisible()));
  const size = page.viewportSize()!;
  for (const height of [size.height, 640]) {
    await page.setViewportSize({ width: size.width, height });
    // Ohne Scrollen sichtbar und an keiner Stelle verdeckt.
    await expect(peek).toBeInViewport({ ratio: 1 });
    const free = await peek.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return [0.1, 0.5, 0.9].every((x) => el.contains(document.elementFromPoint(r.left + r.width * x, r.top + r.height / 2)));
    });
    expect(free, `frei bei ${size.width}×${height}`).toBe(true);
  }
  // Kleine Handys: Auch „Du bist am Zug“ steht ganz über dem eigenen Bereich.
  for (const [width, height] of [[360, 640], [390, 664], [375, 812]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    const gap = () => page.evaluate(() => document.querySelector('.me')!.getBoundingClientRect().top - document.querySelector('.trickzone .status')!.getBoundingClientRect().bottom);
    await expect.poll(gap, { message: `Statuszeile frei bei ${width}×${height}` }).toBeGreaterThanOrEqual(0);
  }
  await peek.click();
  await expect(page.getByRole('group', { name: 'Letzter Stich' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Zurück zum Stich' })).toBeVisible();
});
