import { type Browser, type Page, expect, test } from '@playwright/test';
import { createAccount, freshStart } from './helpers';

/** Freunde einladen: Der Testserver kennt Konten, verschickt aber keine Benachrichtigungen; die Einladung erscheint in der App. */
const serverUrl = 'http://127.0.0.1:8799';

const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
};

async function player(browser: Browser, name: string) {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = test.info().project.use;
  const page = await (await browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch })).newPage();
  await freshStart(page, {}, { 'doppelkopf.online.v1': JSON.stringify({ name, way: 'server', serverUrl }) }, serverUrl);
  return page;
}

const openOnline = async (p: Page) => {
  await p.getByLabel('Menü und Einstellungen').click();
  await p.getByRole('button', { name: 'Mit anderen spielen' }).click();
  await p.getByRole('button', { name: 'Online spielen' }).click();
};

test('Freundschaft anfragen, annehmen, einladen und mit einem Tippen am Tisch sitzen', async ({ browser }) => {
  test.setTimeout(90_000);
  const tag = Math.random().toString(36).slice(2, 8);
  const [till, anna] = [await player(browser, `Till ${tag}`), await player(browser, `Anna ${tag}`)];
  for (const p of [anna, till]) {
    await openOnline(p);
    await p.getByRole('button', { name: 'Freunde', exact: true }).click();
    await createAccount(p);
    await expect(p.getByLabel('Name des Spielerkontos')).toBeVisible();
  }
  await till.getByLabel('Name des Spielerkontos').fill(`Niemand ${tag}`);
  await till.getByRole('button', { name: 'Anfragen' }).click();
  await expect(till.getByRole('button', { name: 'Anleitung schicken' })).toBeVisible();
  await shot(till, 'kein-konto');
  await till.getByLabel('Name des Spielerkontos').fill(`anna ${tag}`);
  await till.getByRole('button', { name: 'Anfragen' }).click();
  await expect(till.getByText(`Anna ${tag}: noch nicht angenommen`)).toBeVisible();
  await expect(till.getByRole('button', { name: 'Anleitung schicken' })).toHaveCount(0);
  await anna.getByRole('button', { name: 'Fertig' }).click();
  await anna.getByRole('button', { name: 'Freunde (1 Anfrage)' }).click();
  await shot(anna, 'anfrage');
  await anna.getByRole('button', { name: `Till ${tag} annehmen` }).click();
  await expect(anna.getByRole('button', { name: `Till ${tag} entfernen` })).toBeVisible();
  await anna.getByRole('button', { name: 'Fertig' }).click();
  await anna.getByRole('button', { name: 'Abbrechen' }).click();

  await till.getByRole('button', { name: 'Fertig' }).click();
  await till.getByRole('button', { name: 'Tisch eröffnen' }).click();
  await till.getByRole('button', { name: 'Freunde einladen' }).click();
  const dlg = till.getByRole('dialog', { name: 'Freunde einladen' });
  await expect(dlg.getByRole('button', { name: new RegExp(`^Anna ${tag}`) })).toBeVisible();
  await shot(till, 'einladen');
  await dlg.getByRole('button', { name: new RegExp(`^Anna ${tag}`) }).click();
  await expect(dlg.getByText(/✓ Eingeladen/)).toBeVisible();
  await shot(till, 'eingeladen');
  await dlg.getByRole('button', { name: 'Fertig' }).click();

  await anna.reload();
  await expect(anna.locator('.invite-bar')).toContainText(`Till ${tag} lädt dich ein: Doppelkopf`);
  await shot(anna, 'einladung');
  await anna.getByRole('button', { name: 'Mitspielen' }).click();
  await expect(anna.getByText(/Du bist verbunden/)).toBeVisible();
  await expect(till.locator('.lobby')).toContainText(`Anna ${tag}`);
  // Angenommen heißt erledigt: Nach dem Neuladen steht sie nicht wieder da.
  await anna.goto(serverUrl);
  await expect(anna.locator('.info')).toContainText('Runde 1 von');
  await anna.waitForTimeout(1000);
  await expect(anna.locator('.invite-bar')).toHaveCount(0);
  for (const p of [till, anna]) await p.context().close();
});
