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
    const gap = () => page.evaluate(() => document.querySelector('.me .seatinfo')!.getBoundingClientRect().top - document.querySelector('.me .status')!.getBoundingClientRect().bottom);
    await expect.poll(gap, { message: `Statuszeile frei bei ${width}×${height}` }).toBeGreaterThanOrEqual(0);
  }
  await peek.click();
  await expect(page.getByRole('group', { name: 'Letzter Stich' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Zurück zum Stich' })).toBeVisible();
});

/** Am PC passt der Tisch ins Fenster: Muss man scrollen, schiebt sich die Hand über Stich und Statuszeile. */
test('Tisch passt mit vielen Ansagen ohne Scrollen ins Fenster, rote Sperrzeile ist frei', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop', 'Fenstergrößen am PC');
  // Festes Blatt ohne Vorbehalte: Bei einer Hochzeit darf man erst nach der Klärung ansagen, und jeder Stich sperrt hier zehn Sekunden.
  await page.addInitScript(() => {
    const random = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (a) => (a instanceof Uint32Array && a.length === 1 ? (a.fill(39595), a) : random(a));
  });
  await freshStart(page, { tips: true, blockSeconds: 10 });
  const start = page.getByRole('button', { name: 'Spiel starten' });
  if (await start.isVisible().catch(() => false)) await start.click();
  const open = page.getByRole('button', { name: 'An- und Absagen' });
  await playUntil(page, () => open.isVisible());
  // Langer Ansagen-Kasten wie bei einem Solo mit überstimmtem Vorbehalt und mehreren Absagen.
  await page.locator('.log').evaluate((log) => {
    const p = '<p class="kind">Reines Kreuz-Solo von Eitler Esel (Pflicht)</p>';
    log.insertAdjacentHTML('beforeend', p.repeat(8));
  });
  for (const [width, height] of [[1860, 900], [1536, 730], [1366, 700]] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight), { message: `kein Scrollen bei ${width}×${height}` }).toBeLessThanOrEqual(0);
  }
  await open.click();
  await page.locator('.announce .ann').first().click();
  const red = page.locator('.me .status.blocked');
  await expect(red).toContainText('Nach der Ansage gesperrt');
  // Auch die große Einblendung („Du sagst Kontra!“) lässt die Zeile frei.
  const banner = page.locator('.table > .banner');
  if (await banner.isVisible()) expect(await banner.evaluate((b) => b.getBoundingClientRect().bottom <= document.querySelector('.me .status.blocked')!.getBoundingClientRect().top)).toBe(true);
  const gap = await page.evaluate(() => document.querySelector('.me .seatinfo')!.getBoundingClientRect().top - document.querySelector('.me .status.blocked')!.getBoundingClientRect().bottom);
  expect(gap).toBeGreaterThanOrEqual(0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/gesperrt.png` });
});
