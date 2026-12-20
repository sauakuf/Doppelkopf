import { type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Skat-Einstellungen: Tutorial gesehen, schnelle Computer, dazu weitere Einträge. */
const skatStorage = (extra: Record<string, string> = {}, deck = 'franzoesisch') => ({
  'skat.tutorial.v1': '1',
  'skat.prefs.v1': JSON.stringify({ deck, tempo: 'schnell' }),
  ...extra,
});

async function switchGame(page: Page, name: 'Skat' | 'Bauernskat' | 'Doppelkopf') {
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Spiel wechseln' }).click();
  await page.getByRole('group', { name: 'Spiele' }).getByRole('button', { name: new RegExp(`^${name}`) }).click();
}

/** Spielt Skat als Mensch: reizt nicht (Passe), legt die erste erlaubte Karte, bis die Bedingung erfüllt ist. */
async function playSkat(page: Page, done: () => Promise<boolean>, maxSteps = 600) {
  for (let i = 0; i < maxSteps; i++) {
    if (await done()) return;
    const pass = page.locator('.bid-panel').getByRole('button', { name: /^Passe/ });
    if (await pass.isVisible().catch(() => false)) {
      await pass.click();
      continue;
    }
    const weiter = page.getByRole('button', { name: 'Weitergeben' });
    if (await weiter.isVisible().catch(() => false)) {
      await weiter.click();
      continue;
    }
    const card = page.locator('.skat-hand button.card.playable, .stacks.mine button.card.playable').first();
    if (await card.isVisible().catch(() => false)) {
      await card.focus().catch(() => undefined);
      await page.keyboard.press('Enter').catch(() => undefined);
      continue;
    }
    const decl = page.locator('.declare-panel .row button').first();
    if (await decl.isVisible().catch(() => false)) {
      await decl.click();
      continue;
    }
    await page.waitForTimeout(150);
  }
  expect(await done(), 'Spielende nicht erreicht').toBe(true);
}

test.describe('Skat', () => {
  test('Spielauswahl: von Doppelkopf zu Skat und zurück, jeder Spielstand bleibt', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await freshStart(page, {}, skatStorage());
    await expect(page.locator('button.card')).toHaveCount(12);
    await switchGame(page, 'Skat');
    await page.getByRole('button', { name: 'Mischen und geben' }).click();
    await expect(page.getByRole('heading', { name: 'Skat' })).toBeVisible();
    await expect(page.locator('.skat-hand button.card')).toHaveCount(10);
    await expect(page.getByLabel('Skat', { exact: true }).locator('img')).toHaveCount(2);
    await page.reload();
    await expect(page.locator('.skat-hand button.card')).toHaveCount(10);
    await switchGame(page, 'Doppelkopf');
    await expect(page.locator('button.card')).toHaveCount(12);
    expect(errors).toEqual([]);
  });

  test('ein ganzes Spiel bis zum Ergebnis, danach die Spielliste', async ({ page }) => {
    await freshStart(page, {}, skatStorage({ 'doppelkopf.game.v1': 'skat', 'skat.setup.v1': JSON.stringify({ rounds: 2, levels: ['leicht', 'leicht'], rules: { ramsch: true } }) }));
    await page.getByRole('button', { name: 'Mischen und geben' }).click();
    const next = page.getByRole('button', { name: 'Nächstes Spiel' });
    await playSkat(page, () => next.isVisible());
    await expect(page.locator('.skat-result')).toContainText(/gewinnt|verliert|gewinnst|verlierst|Ramsch|Durchmarsch|gepasst/);
    await next.click();
    await page.getByRole('button', { name: 'Spielliste' }).first().click();
    const sheet = page.getByRole('dialog', { name: 'Spielliste' });
    await expect(sheet.locator('tbody tr')).toHaveCount(1);
    await expect(sheet.getByText(/Wertung/)).toBeVisible();
  });

  test('Alleinspieler: reizen, Skat aufnehmen, drücken und ansagen', async ({ page }) => {
    await freshStart(page, {}, skatStorage({ 'doppelkopf.game.v1': 'skat', 'skat.setup.v1': JSON.stringify({ rounds: 2, levels: ['random', 'random'] }) }));
    await page.getByRole('button', { name: 'Mischen und geben' }).click();
    // Immer weiterreizen bzw. halten, bis wir den Skat bekommen.
    const pickup = page.getByRole('button', { name: 'Skat aufnehmen' });
    for (let i = 0; i < 200 && !(await pickup.isVisible().catch(() => false)); i++) {
      const bid = page.locator('.bid-panel button.primary');
      if (await bid.isVisible().catch(() => false)) await bid.click();
      else await page.waitForTimeout(100);
    }
    await pickup.click();
    await expect(page.locator('.skat-hand button.card')).toHaveCount(12);
    const cards = page.locator('.skat-hand button.card.playable');
    await cards.nth(0).click();
    await cards.nth(1).click();
    await page.getByRole('button', { name: 'Drücken (2/2)' }).click();
    await page.getByRole('group', { name: 'Spielart' }).getByRole('button', { name: 'Grand' }).click();
    await page.getByRole('button', { name: 'Grand ansagen' }).click();
    await expect(page.getByText(/Du spielst Grand/)).toBeVisible();
    await expect(page.locator('.skat-hand button.card')).toHaveCount(10);
  });

  test('Skat zu fünft (alle spielen): Voll und Leer, drücken mit drei Karten, Spiel bis zum Ergebnis', async ({ page }) => {
    await freshStart(page, {}, skatStorage({ 'doppelkopf.game.v1': 'skat', 'skat.setup.v1': JSON.stringify({ rounds: 2, levels: ['random', 'random', 'random', 'random'] }) }));
    await page.getByRole('group', { name: 'Tisch' }).getByRole('button', { name: /Zu fünft, alle spielen/ }).click();
    await expect(page.getByText('Ihr seid zu fünft')).toBeVisible();
    await page.getByRole('button', { name: 'Mischen und geben' }).click();
    await expect(page.locator('.skat-hand button.card')).toHaveCount(9);
    await expect(page.locator('.opp')).toHaveCount(4);
    const pickup = page.getByRole('button', { name: 'Skat aufnehmen' });
    for (let i = 0; i < 200 && !(await pickup.isVisible().catch(() => false)); i++) {
      const bid = page.locator('.bid-panel button.primary');
      if (await bid.isVisible().catch(() => false)) await bid.click();
      else await page.waitForTimeout(100);
    }
    await pickup.click();
    await expect(page.locator('.skat-hand button.card')).toHaveCount(12);
    const cards = page.locator('.skat-hand button.card.playable');
    for (let i = 0; i < 3; i++) await cards.nth(i).click();
    await page.getByRole('button', { name: 'Drücken (3/3)' }).click();
    const kinds = page.getByRole('group', { name: 'Spielart' });
    await expect(kinds.getByRole('button', { name: 'Voll' })).toBeVisible();
    await expect(kinds.getByRole('button', { name: 'Leer' })).toBeVisible();
    await kinds.getByRole('button', { name: 'Grand' }).click();
    await page.getByRole('button', { name: 'Grand ansagen' }).click();
    await expect(page.getByText(/Du spielst Grand/)).toBeVisible();
    await expect(page.locator('.skat-hand button.card')).toHaveCount(9);
    const next = page.getByRole('button', { name: 'Nächstes Spiel' });
    await playSkat(page, () => next.isVisible());
    await expect(page.locator('.skat-result')).toContainText(/Du (gewinnst|verlierst) Grand/);
  });
});

test.describe('Bauernskat', () => {
  test('ein Spiel mit deutschem Blatt bis zum Ergebnis', async ({ page }) => {
    await freshStart(page, {}, skatStorage({ 'doppelkopf.game.v1': 'bauernskat' }, 'deutsch'));
    await page.getByRole('button', { name: 'Austeilen' }).click();
    await expect(page.locator('.stacks .stack')).toHaveCount(16);
    const next = page.getByRole('button', { name: /^Nächstes Spiel$|^Partie abschließen$/ });
    await playSkat(page, () => next.isVisible(), 800);
    await expect(page.locator('.skat-result')).toContainText(/gewinn|verlier|Ramsch|gepasst/);
  });
});
