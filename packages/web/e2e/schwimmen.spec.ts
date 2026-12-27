import { type Browser, type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

const serverUrl = 'http://127.0.0.1:8799';
const storage = { 'schwimmen.rules.v1': '1', 'skat.prefs.v1': JSON.stringify({ tempo: 'schnell' }) };

/** Mit SHOTS=Ordner entstehen Bildschirmfotos (zum Anschauen, nicht Teil der Prüfung). */
const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
};
const next = (p: Page) => p.getByRole('button', { name: 'Nächstes Spiel' });
const over = (p: Page) => p.getByRole('button', { name: 'Revanche' });

/** Ein Schritt als Mensch: Päckchen behalten oder klopfen bzw. schieben. */
async function step(p: Page, names = ['Behalten', 'Klopfen', 'Schieben']) {
  for (const name of names) {
    const b = p.getByRole('button', { name, exact: true, disabled: false });
    if (await b.isVisible()) return b.click({ timeout: 2000 }).catch(() => undefined);
  }
}

test('Schwimmen gegen Computer: aus der Spielauswahl, tauschen und eine ganze Partie', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await freshStart(page, {}, { 'skat.prefs.v1': storage['skat.prefs.v1'] });
  await page.getByRole('button', { name: 'Spiel wechseln' }).click();
  await page.getByRole('group', { name: 'Spiele' }).getByRole('button', { name: /^Schwimmen/ }).click();
  await expect(page.getByRole('dialog', { name: 'So geht Schwimmen' })).toBeVisible();
  await shot(page, 'regeln');
  await page.getByRole('button', { name: 'Alles klar' }).click();
  const setup = page.getByRole('dialog', { name: 'Neue Partie Schwimmen' });
  await setup.getByRole('combobox', { name: /^Leben/ }).selectOption('1');
  await shot(page, 'setup');
  await setup.getByRole('button', { name: 'Austeilen' }).click();
  await expect(page.locator('.sw-others .sw-seat')).toHaveCount(3);

  let swapped = false;
  for (let i = 0; i < 1500 && !(swapped && (await over(page).isVisible())); i++) {
    const skip = page.getByRole('button', { name: 'Bis zum Ende vorspulen' });
    if (await skip.isVisible()) await skip.click();
    // Das Blatt ist zufällig: War die Partie vorbei, bevor man tauschen konnte, noch eine.
    else if (await over(page).isVisible()) await over(page).click();
    else if (await next(page).isVisible()) await next(page).click();
    else if (!swapped && (await page.getByRole('button', { name: 'Schieben', disabled: false }).isVisible())) {
      const mine = page.getByRole('group', { name: 'Deine Karten' }).getByRole('button').first();
      const mid = page.getByRole('group', { name: 'Mitte' }).getByRole('button').first();
      const label = await mid.getAttribute('aria-label');
      await mine.click();
      await mid.click();
      await shot(page, 'tauschen');
      await page.getByRole('button', { name: /^Tauschen \(/ }).click();
      await expect(page.getByRole('group', { name: 'Deine Karten' }).getByRole('button', { name: label!, exact: true })).toBeVisible();
      swapped = true;
    } else {
      // Vor dem Tauschen nicht klopfen: Man kann seit der Abfrage oben gerade erst an die Reihe gekommen sein.
      await step(page, swapped ? undefined : ['Behalten']);
      await page.waitForTimeout(40);
    }
  }
  await expect(over(page)).toBeVisible();
  expect(swapped).toBe(true);
  await shot(page, 'ende');
  await over(page).click();
  await expect(page.getByText('Spiel 1', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('Schwimmen zu neunt passt auf den Bildschirm, der Stand bleibt nach dem Neuladen', async ({ page }) => {
  await freshStart(page, {}, { ...storage, 'doppelkopf.game.v1': 'schwimmen' });
  await page.getByLabel('Spieler am Tisch').selectOption('9');
  await page.getByRole('button', { name: 'Austeilen' }).click();
  await expect(page.locator('.sw-others .sw-seat')).toHaveCount(8);
  for (let i = 0; i < 600 && !(await next(page).isVisible()); i++) {
    if (i === 20) await shot(page, 'neun');
    await step(page);
    await page.waitForTimeout(60);
  }
  await shot(page, 'neun-ergebnis');
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(wide).toBeLessThanOrEqual(0);
  const text = await page.locator('.skat-result').innerText();
  await page.reload();
  expect(await page.locator('.skat-result').innerText()).toBe(text);
});

async function newPage(browser: Browser) {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL } = test.info().project.use;
  const page = await (await browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL })).newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return { page, errors };
}

async function openOnline(page: Page, name: string) {
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Mit anderen spielen' }).click();
  await page.getByRole('button', { name: 'Online spielen' }).click();
  const dlg = page.getByRole('dialog', { name: /online spielen/i });
  await dlg.getByLabel('Dein Name').fill(name);
  await dlg.getByRole('button', { name: /Über eigenen Server/ }).click();
  await dlg.getByLabel('Serveradresse').fill(serverUrl);
  return dlg;
}

for (const secret of [false, true])
  test(`Schwimmen online${secret ? ' am Server-Tisch (geheim)' : ''}: zwei Menschen und ein Computer`, async ({ browser }) => {
    const host = await newPage(browser);
    const guest = await newPage(browser);
    const both = [host.page, guest.page];
    await freshStart(host.page, {}, { ...storage, 'doppelkopf.game.v1': 'schwimmen' });
    await host.page.getByRole('button', { name: 'Austeilen' }).click();
    const dlg = await openOnline(host.page, 'Till');
    if (secret) await dlg.getByRole('button', { name: /Der Server \(geheim\)/ }).click();
    await dlg.getByRole('button', { name: 'Tisch eröffnen' }).click();
    await expect(host.page.locator('.room-code')).toHaveText(/^[A-Z0-9]{6}$/);
    const code = (await host.page.locator('.room-code').textContent())!.trim();
    await freshStart(guest.page, {}, { 'skat.prefs.v1': storage['skat.prefs.v1'] });
    const join = await openOnline(guest.page, 'Anna');
    await join.getByLabel('Spielcode').fill(code);
    await join.getByRole('button', { name: 'Beitreten' }).click();
    await expect(guest.page.getByRole('dialog', { name: `Schwimmen-Tisch ${code}` })).toBeVisible();
    await expect(host.page.locator('.lobby')).toContainText('Anna');
    await host.page.getByLabel('Spieler am Tisch').selectOption('3');
    await shot(host.page, `lobby${secret ? '-geheim' : ''}`);
    await host.page.getByRole('button', { name: 'Spiel starten' }).click();
    for (const p of both) {
      await expect(p.getByRole('heading', { name: 'Schwimmen' })).toBeVisible();
      await expect(p.locator('.sw-others .sw-seat')).toHaveCount(2);
    }
    for (let i = 0; i < 800 && !((await next(host.page).isVisible()) && (await next(guest.page).isVisible())); i++) {
      for (const p of both) await step(p);
      await host.page.waitForTimeout(50);
    }
    await shot(guest.page, 'online-ergebnis');
    await next(host.page).click();
    await expect(host.page.getByRole('button', { name: 'Warte auf Anna' })).toBeVisible();
    await next(guest.page).click();
    for (const p of both) await expect(p.getByText('Spiel 2', { exact: true })).toBeVisible();
    await guest.page.close();
    await host.page.getByRole('button', { name: 'Durch Computer ersetzen?' }).click();
    await expect(host.page.getByText(/Anna ist nicht verbunden, ein Computer spielt solange/)).toBeVisible();
    expect([...host.errors, ...guest.errors]).toEqual([]);
  });
