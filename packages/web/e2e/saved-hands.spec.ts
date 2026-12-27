import { expect, test } from '@playwright/test';
import { createAccount, fastBots, freshStart, playUntil } from './helpers';

const SERVER = 'http://127.0.0.1:8799';

test('Blatt speichern, nochmal spielen und vergleichen; Revanche mit gleichem Blatt', async ({ page }, info) => {
  const shot = async (name: string) => {
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}-${info.project.name}.png` });
  };
  await freshStart(page, {}, { 'doppelkopf.beta.v1': JSON.stringify({ server: SERVER, key: 'test', hashed: true }) });
  // Neue Runde mit der Hausregel Revanche.
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Neues Spiel' }).click();
  await page.getByText('Regeln anpassen').click();
  await page.getByLabel(/Revanche mit gleichem Blatt erlauben/).check();
  await page.getByRole('dialog').getByRole('button', { name: 'Mischen und geben' }).click();
  await fastBots(page);

  const save = page.getByRole('button', { name: 'Blatt speichern' });
  const next = page.getByRole('button', { name: 'Nächste Runde' });
  // Ein geschmissenes Spiel lässt sich nicht speichern: dann das nächste.
  await playUntil(page, async () => {
    if (await save.isVisible()) return true;
    if (await next.isVisible()) await next.click();
    return false;
  });
  await save.click();
  await expect(page.getByText(/Auf diesem Gerät gespeichert/)).toBeVisible();
  // Der Knopf schaltet um: Noch einmal tippen nimmt das Blatt wieder heraus.
  const stored = () => page.evaluate(() => (JSON.parse(localStorage.getItem('doppelkopf.blaetter.v1') ?? '[]') as unknown[]).length);
  const saved = page.getByRole('button', { name: 'Blatt gespeichert ✓', pressed: true });
  expect(await stored()).toBe(1);
  const at = (await saved.boundingBox())!;
  await saved.click();
  await expect(page.getByText(/Blatt entfernt/)).toBeVisible();
  expect(await stored()).toBe(0);
  // Der nächste Tipp trifft wieder denselben Knopf. Ein paar Pixel Höhe macht der kürzere Hinweis im mittigen Dialog aus.
  const now = (await save.boundingBox())!;
  expect([now.x, now.width]).toEqual([at.x, at.width]);
  expect(Math.abs(now.y - at.y)).toBeLessThan(at.height / 2);
  await shot('entfernt');
  await save.click();
  await expect(saved).toBeEnabled();
  expect(await stored()).toBe(1);
  await shot('abrechnung');
  await page.getByRole('button', { name: 'Revanche, gleiches Blatt' }).click();
  await expect(page.getByText(/^Revanche: gleiche Karten/)).toBeVisible();
  await expect(page.locator('button.card')).toHaveCount(12);

  // Mit Konto wandert das Blatt zum Server.
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Üben', exact: true }).click();
  await page.getByRole('button', { name: 'Gespeicherte Blätter' }).click();
  const list = page.getByRole('dialog', { name: 'Gespeicherte Blätter' });
  await expect(list.locator('.hands-list li')).toHaveCount(1);
  await list.getByLabel('Name für das Konto').fill(`B${info.project.name}${Date.now() % 1e6}`);
  await createAccount(page);
  await expect(list.getByLabel('Name für das Konto')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('doppelkopf.blaetter.v1'))).toBeNull();
  await expect(list.locator('.hands-list li')).toHaveCount(1);

  await list.getByRole('button', { name: 'Nochmal spielen' }).click();
  await page.getByRole('button', { name: 'Karten aufnehmen' }).click();
  await expect(page.getByText(/^Gespeichertes Blatt vom/)).toBeVisible();
  await fastBots(page);
  // Beim ersten Mal lag immer die erste spielbare Karte, jetzt einmal die letzte.
  const playable = page.locator('button.card.playable');
  // Doppelte Karten sind gleich: Es müssen zwei verschiedene spielbar sein.
  await playUntil(page, async () => new Set(await playable.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))).size > 1);
  await playable.last().focus();
  await page.keyboard.press('Enter');
  const compare = page.getByRole('button', { name: 'Mit damals vergleichen' });
  await playUntil(page, () => compare.isVisible());
  await expect(save).toHaveCount(0);
  await compare.click();
  const cmp = page.getByRole('dialog', { name: 'Damals und jetzt' });
  await expect(cmp.getByText(/statt .* für dich/)).toBeVisible();
  await expect(cmp.getByText(/hast du .* gelegt, damals/)).toBeVisible();
  await expect(cmp.locator('.cmp-tricks tbody tr').first()).toBeVisible();
  await shot('vergleich');
  await cmp.getByRole('heading', { name: 'Stich für Stich' }).scrollIntoViewIfNeeded();
  await cmp.locator('.cmp-tricks tbody tr').nth(2).scrollIntoViewIfNeeded();
  await shot('stiche');
  await cmp.getByRole('button', { name: 'Zur Liste' }).click();
  await expect(list.getByText(/Nochmal gespielt/)).toBeVisible();
  await shot('liste');
  await list.getByRole('button', { name: 'Zurück zum Tisch' }).click();
  await expect(page.getByText(/^Revanche: gleiche Karten/)).toBeVisible();
});
