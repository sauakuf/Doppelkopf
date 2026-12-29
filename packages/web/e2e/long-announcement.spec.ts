import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Wie in `schweine.json`, aber ein Computer hat beide Kreuz-Damen und sagt eine Hochzeit an: Er bekommt seinen Partner im ersten Stich. */
const HOCHZEIT = (() => {
  const t = JSON.parse(readFileSync(new URL('./fixtures/schweine.json', import.meta.url), 'utf8'));
  const swap = (seat: number, from: string, to: string) => (t.initialHands[seat][t.initialHands[seat].indexOf(from)] = to);
  swap(1, 'pik-D-2', 'kreuz-D-1');
  swap(2, 'kreuz-D-1', 'pik-D-2');
  t.actions[1].reservation = { type: 'hochzeit' };
  return JSON.stringify(t);
})();

/** Ist die Seite breiter als das Handy, verschiebt sich alles, und Knöpfe wie „Abrechnung zeigen“ reagieren nicht mehr richtig. */
test('Eine lange Spielansage macht die Seite auf dem Handy nicht zu breit', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 839 });
  await freshStart(page, {}, { 'doppelkopf.table.v1': HOCHZEIT });
  const kind = page.locator('.log .kind');
  await expect(kind).toHaveText(/^Hochzeit: .+ mit .+ \(erster fremder Stich\)$/);
  for (const [width, height] of [[412, 839], [390, 664], [375, 812], [360, 640]] as const) {
    await page.setViewportSize({ width, height });
    const over = () => page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.querySelector('.log .kind')!.getBoundingClientRect().right) - document.documentElement.clientWidth);
    await expect.poll(over, { message: `Breite bei ${width}×${height}` }).toBeLessThanOrEqual(0);
    await page.evaluate(() => window.scrollTo(0, 0));
    // Die Statuszeile steht frei zwischen Stich und eigenem Namensschild.
    const gap = () =>
      page.evaluate(() => {
        const box = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
        const status = box('.me .status');
        return Math.min(box('.me .seatinfo').top - status.bottom, status.top - box('.trickzone').bottom);
      });
    await expect.poll(gap, { message: `Statuszeile frei bei ${width}×${height}` }).toBeGreaterThanOrEqual(0);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ansage-${width}.png` });
  }
});
