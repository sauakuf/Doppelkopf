import { type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Übungsspiele aus den Regeln heraus: immer dem Vorschlag folgen bis zum Ende. Schafkopf steht in schafkopf.spec.ts. */
const PREFS = { 'skat.prefs.v1': JSON.stringify({ deck: 'franzoesisch', tempo: 'schnell' }) };

/** Mit SHOTS=Ordner entstehen Bildschirmfotos (zum Anschauen, nicht Teil der Prüfung). */
const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
};

async function practice(page: Page, game: string, step: (hint: string) => Promise<boolean>, end: string, setup: string) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await freshStart(page, {}, { ...PREFS, 'doppelkopf.game.v1': game });
  await page.getByRole('button', { name: 'Übungsspiel starten' }).click();
  const box = page.locator('.practice-hint');
  const result = page.locator('.skat-result');
  let seen = '';
  let n = 0;
  for (let i = 0; i < 1200 && !(await result.isVisible()); i++) {
    const hint = (await box.textContent({ timeout: 500 }).catch(() => '')) ?? '';
    if (hint !== seen) await shot(page, `${game}-${String(n++).padStart(2, '0')}`);
    seen = hint;
    if (!(await step(hint))) await page.waitForTimeout(50);
  }
  await expect(result).toContainText(end);
  await shot(page, `${game}-ende`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Noch einmal' }).click();
  await expect(box).toBeVisible();
  await page.getByRole('button', { name: 'Übungsspiel beenden' }).click();
  await expect(page.getByRole('dialog', { name: setup })).toBeVisible();
  expect(errors).toEqual([]);
}

/** Den ersten sichtbaren Knopf drücken. Klick direkt auf das Element: Auf dem Handy überdecken sich die Karten. */
async function press(page: Page, selectors: string[]): Promise<boolean> {
  for (const s of selectors) {
    const l = page.locator(s).first();
    if (await l.isVisible()) return l.dispatchEvent('click', undefined, { timeout: 2000 }).then(() => true, () => false);
  }
  return false;
}

test('Mau-Mau: Übungsspiel', async ({ page }) => {
  // Ziehen nur, wenn der Vorschlag es sagt: Der Knopf ist auch da, sobald man eine Karte legen könnte.
  const step = (hint: string) => press(page, ['.mau-buttons button.re', '.mau-picker button.primary', '.mau-hand button.card.tip', ...(/Tippe auf „[^“]*ziehen“/.test(hint) ? ['.mau-buttons button:has-text("ziehen")'] : [])]);
  await practice(page, 'maumau', step, 'Du hast zuerst alle Karten abgelegt', 'Neue Partie Mau-Mau');
});

test('Rommé: Übungsspiel', async ({ page }) => {
  const step = async (hint: string) => {
    if (hint.includes('vom Stapel')) return press(page, ['.mau-buttons button:has-text("Vom Stapel ziehen")']);
    if (hint.includes('Tippe auf die Ablage')) return press(page, ['.mau-buttons button:text-matches("nehmen$")']);
    if (!(await page.locator('.romme-hand button.card.tip').count())) return false;
    // Erst alle markierten Karten auswählen, dann auslegen, anlegen oder abwerfen.
    if (await press(page, ['.romme-hand button.card.tip:not(.picked)'])) return true;
    return press(page, [...(hint.includes('„Auslegen“') ? ['.mau-buttons button.primary:enabled'] : hint.includes('eine Meldung') || hint.includes('Joker für') ? ['.mau-buttons button:has-text("anlegen")', '.romme-meld.can'] : ['.mau-buttons button:enabled:has-text("Abwerfen")'])]);
  };
  await practice(page, 'romme', step, 'Du hast zuerst alle Karten abgelegt', 'Neue Partie Rommé');
});

test('Schwimmen: Übungsspiel', async ({ page }) => {
  const step = async (hint: string) => {
    if (hint.includes('„Zweites Päckchen“')) return press(page, ['.declare-panel button:has-text("Zweites Päckchen")']);
    if (hint.includes('„Schieben“')) return press(page, ['.sw-actions button:enabled:has-text("Schieben")']);
    if (!hint.includes('Mein Vorschlag')) return false;
    return press(page, [`.sw-actions button:text-is("${hint.includes('und klopfen“') ? 'Tauschen und klopfen' : 'nichts'}")`, '.sw-actions button.primary', 'button.card.tip:not(.picked):enabled']);
  };
  await practice(page, 'schwimmen', step, 'Du hast 28 Punkte', 'Neue Partie Schwimmen');
});

test('Stiche ansagen: Übungsspiel', async ({ page }) => {
  await practice(page, 'stiche', () => press(page, ['.practice-hint button', '.st-bids button.primary', '.skat-hand button.card.tip']), 'hier also 12', 'Neue Partie');
});
