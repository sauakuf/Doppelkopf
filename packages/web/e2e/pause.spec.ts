import { type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Mit SHOTS=Ordner entstehen Bildschirmfotos (zum Anschauen, nicht Teil der Prüfung). */
const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
};
/** Alles, was gespeichert ist: Zieht ein Computer, ändert sich der Spielstand. */
const saved = (p: Page) => p.evaluate(() => JSON.stringify(localStorage));

/** Der Pause-Knopf steht direkt links vom Ton-Knopf in derselben Zeile. */
async function besideMute(page: Page) {
  const pause = (await page.getByRole('button', { name: 'Pause', exact: true }).boundingBox())!;
  const mute = (await page.getByRole('button', { name: 'Ton stummschalten' }).boundingBox())!;
  expect(Math.abs(pause.y - mute.y)).toBeLessThan(2);
  expect(mute.x - pause.x - pause.width).toBeGreaterThanOrEqual(0);
  expect(mute.x - pause.x - pause.width).toBeLessThan(20);
}

/** In der Pause geht das Zahnrad-Menü wie ohne laufendes Spiel. Nach jedem Dialog ist immer noch Pause. */
async function menuInPause(page: Page, name: string) {
  const pause = page.getByRole('dialog', { name: 'Pause' });
  const gear = page.getByLabel('Menü und Einstellungen');
  const settings = page.getByRole('dialog', { name: 'Einstellungen' });
  await gear.click();
  await page.locator('.gear-pop').getByRole('button', { name: 'Mein Profil' }).click();
  await shot(page, `${name}-pause-menue`);
  await page.getByRole('button', { name: 'Profil ansehen' }).click();
  await page.getByRole('dialog', { name: 'Mein Profil' }).getByRole('button', { name: 'Schließen' }).click();
  await expect(pause).toBeVisible();
  await gear.click();
  await page.locator('.gear-pop').getByRole('button', { name: 'Einstellungen', exact: true }).click();
  await settings.getByRole('button', { name: 'Fertig' }).click();
  await expect(settings).toBeHidden();
  await expect(pause).toBeVisible();
  // Escape schließt erst die Einstellungen, dann das Menü, nicht gleich die Pause.
  await gear.click();
  await page.locator('.gear-pop').getByRole('button', { name: 'Einstellungen', exact: true }).click();
  await expect(settings).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(settings).toBeHidden();
  await gear.click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.gear-pop')).toBeHidden();
  await expect(pause).toBeVisible();
}

/** Pause drücken, während die Computer am Zug sind: Nichts bewegt sich, danach geht es weiter. */
async function pauseHolds(page: Page, name: string) {
  await besideMute(page);
  await shot(page, `${name}-knopf`);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Pause' });
  await expect(dialog).toBeVisible();
  const before = await saved(page);
  // Länger als die Übersicht der Vorbehalte die Computer ohnehin warten lässt (5 Sekunden).
  await page.waitForTimeout(6500);
  expect(await saved(page)).toBe(before);
  await shot(page, `${name}-pause`);
  await menuInPause(page, name);
  expect(await saved(page)).toBe(before);
  await dialog.getByRole('button', { name: 'Weiterspielen' }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => saved(page), { timeout: 15_000 }).not.toBe(before);
}

test('Pause hält die Computer bei Doppelkopf an', async ({ page }) => {
  await freshStart(page);
  // Nach der eigenen Meldung sind die Computer dran.
  await page.getByRole('button', { name: 'Gesund', exact: true }).click({ timeout: 30_000 });
  await pauseHolds(page, 'doppelkopf');
  // Escape beendet die Pause ebenfalls.
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Pause' })).toBeHidden();
});

const GAMES = [
  ['skat', 'skat.tutorial.v1', 'skat.table.v1'],
  ['bauernskat', 'skat.tutorial.v1', 'skat.bauern.v1'],
  ['schafkopf', 'schafkopf.rules.v1', 'schafkopf.table.v1'],
  ['maumau', 'maumau.rules.v1', 'maumau.table.v1'],
  ['stiche', 'stiche.rules.v1', 'stiche.table.v1'],
  ['schwimmen', 'schwimmen.rules.v1', 'schwimmen.table.v1'],
  ['romme', 'romme.rules.v1', 'romme.table.v1'],
] as const;

for (const [game, seen, key] of GAMES)
  test(`Pause hält die Computer an: ${game}`, async ({ page }) => {
    await freshStart(page, {}, { 'doppelkopf.game.v1': game, [seen]: '1', 'skat.prefs.v1': JSON.stringify({ tempo: 'schnell' }) });
    const table = () => page.evaluate((k) => localStorage.getItem(k), key);
    // Wer anfängt, ist Zufall: neu geben, bis ein Computer am Zug ist und nach der Pause von selbst weiterspielt.
    for (let i = 0; i < 12; i++) {
      await page.getByRole('button', { name: /^(Austeilen|Mischen und geben)$/ }).click({ timeout: 15_000 });
      await page.getByRole('button', { name: 'Pause', exact: true }).click();
      const before = await table();
      await page.waitForTimeout(3000);
      expect(await table()).toBe(before);
      if (i === 0) {
        await shot(page, `${game}-pause`);
        await menuInPause(page, game);
        expect(await table()).toBe(before);
      }
      await page.getByRole('dialog', { name: 'Pause' }).getByRole('button', { name: 'Weiterspielen' }).click();
      await page.waitForTimeout(3000);
      if ((await table()) !== before) return besideMute(page);
      await page.evaluate((k) => localStorage.removeItem(k), key);
      await page.reload();
    }
    throw new Error('Nie war ein Computer zuerst dran');
  });

test('Zahnrad-Menü in der Pause: Dog', async ({ page }) => {
  await freshStart(page, {}, { 'doppelkopf.game.v1': 'dog', 'dog.rules.v1': '1' });
  await page.getByRole('button', { name: /^(Austeilen|Mischen und geben|Partie beginnen)$/ }).click();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await menuInPause(page, 'dog');
});

test('Neues Spiel aus der Pause heraus: Danach ist keine Pause mehr', async ({ page }) => {
  await freshStart(page);
  const pause = page.getByRole('dialog', { name: 'Pause' });
  const button = page.getByRole('button', { name: 'Pause', exact: true });
  await button.click();
  await expect(pause).toBeVisible();
  // Der Tisch ist gesperrt, die Kopfzeile nicht.
  await expect(page.locator('main.layout')).toHaveAttribute('inert', '');
  await button.click();
  await expect(pause).toBeHidden();
  await expect(page.locator('main.layout')).not.toHaveAttribute('inert');
  await button.click();
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Neues Spiel' }).click();
  await page.getByRole('dialog', { name: 'Neues Spiel' }).getByRole('button', { name: /^(Austeilen|Mischen und geben)$/ }).click();
  await expect(pause).toBeHidden();
  await expect(page.locator('main.layout')).not.toHaveAttribute('inert');
});
