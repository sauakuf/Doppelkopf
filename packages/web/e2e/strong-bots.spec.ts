import { expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Je Spiel: gespeicherte Auswahl, Beschriftung der stärksten Stufe und woran man sieht, dass wieder der Mensch dran ist. */
const GAMES = [
  { game: 'bauernskat', setup: 'skat.bauern.setup.v1', rules: 'skat.tutorial.v1', label: 'Profi', hand: 'button.card.playable, .bid-panel button, .declare button' },
  { game: 'schafkopf', setup: 'schafkopf.setup.v1', rules: 'schafkopf.rules.v1', label: 'Großmeister', hand: 'button.card.playable, .bid-panel button:text-is("Weiter")' },
  { game: 'maumau', setup: 'maumau.setup.v1', rules: 'maumau.rules.v1', label: 'Profi', hand: 'button.card.playable, .mau-buttons button' },
  { game: 'schwimmen', setup: 'schwimmen.setup.v1', rules: 'schwimmen.rules.v1', label: 'Großmeister', hand: 'button.card.playable, button:text-is("Behalten"), button:text-is("Schieben"), button:text-is("Nächstes Spiel")' },
  { game: 'stiche', setup: 'stiche.setup.v1', rules: 'stiche.rules.v1', label: 'Profi', hand: 'button.card.playable, .st-bids button:enabled' },
];

for (const g of GAMES)
  test(`${g.game}: Die stärkste Stufe ist wählbar und zieht im Hintergrund`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await freshStart(page, {}, { 'doppelkopf.game.v1': g.game, [g.rules]: '1', 'skat.prefs.v1': JSON.stringify({ deck: 'franzoesisch', tempo: 'schnell' }) });
    const setup = page.getByRole('dialog', { name: /^Neue (Partie|Runde)/ });
    await expect(setup).toBeVisible();
    for (const select of await setup.locator('select:visible').all()) if ((await select.locator('option').allTextContents()).includes(g.label)) await select.selectOption({ label: g.label });
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${g.game}-setup.png` });
    await setup.locator('button.primary').last().click();
    await expect(setup).toBeHidden();
    // Der erste Zug eines Computers dieser Stufe startet den Hintergrundrechner.
    for (let i = 0; i < 40 && !page.workers().length; i++) {
      const mine = page.locator(g.hand).first();
      if (await mine.isVisible().catch(() => false)) await mine.dispatchEvent('click').catch(() => undefined);
      await page.waitForTimeout(250);
    }
    expect(page.workers().length).toBeGreaterThan(0);
    await page.waitForTimeout(2500);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${g.game}-tisch.png` });
    expect(errors).toEqual([]);
  });
