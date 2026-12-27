import { type Browser, type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** „Stiche ansagen“: über die Spielauswahl gegen den Computer und online zu zweit mit Computern. */
const serverUrl = 'http://127.0.0.1:8799';
const PREFS = { 'skat.prefs.v1': JSON.stringify({ tempo: 'schnell' }) };

/** Mit SHOTS=Ordner entstehen Bildschirmfotos (zum Anschauen, nicht Teil der Prüfung). */
const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
};

const result = (p: Page) => p.locator('.st-result');

/**
 * Einen eigenen Zug machen, falls man dran ist: ansagen (0 oder das erste Erlaubte) oder die erste spielbare Karte.
 * Klick direkt auf das Element statt Eingabetaste: Die letzte Karte fällt von selbst, danach träfe die Taste schon „Nächstes Spiel“.
 */
async function move(p: Page): Promise<boolean> {
  for (const b of [p.locator('.st-bids button:enabled').first(), p.locator('button.card.playable').first()])
    if (await b.isVisible()) return b.dispatchEvent('click', undefined, { timeout: 2000 }).then(() => true, () => false);
  return false;
}

async function playGame(pages: Page[]) {
  for (let i = 0; i < 600; i++) {
    if ((await Promise.all(pages.map((p) => result(p).isVisible()))).every(Boolean)) return;
    let moved = false;
    for (const p of pages) if (!(await result(p).isVisible())) moved = (await move(p)) || moved;
    if (!moved) await pages[0]!.waitForTimeout(50);
  }
  throw new Error('Spielende nicht erreicht');
}

test('gegen Computer: Spiel wählen, Regeln, zwei Spiele, Stand bleibt nach dem Neuladen', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await freshStart(page, {}, PREFS);
  await page.getByRole('button', { name: 'Spiel wechseln' }).click();
  await page.getByRole('dialog', { name: 'Spiel wählen' }).getByRole('button', { name: /^Stiche ansagen/ }).click();
  await shot(page, 'regeln');
  await page.getByRole('button', { name: 'Los geht’s' }).click();
  const setup = page.getByRole('dialog', { name: /Neue Partie/ });
  await setup.getByRole('combobox', { name: 'Spieler am Tisch' }).selectOption('6');
  await setup.getByRole('combobox', { name: 'Ablauf' }).selectOption('runter');
  await shot(page, 'neu');
  await setup.getByRole('button', { name: 'Austeilen' }).click();
  await expect(page.locator('.st-opps .seatinfo')).toHaveCount(5);
  await expect(page.getByText('Spiel 1 von 7')).toBeVisible();
  await expect(page.locator('.st-bids')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.hand .card')).toHaveCount(7);
  await page.getByRole('button', { name: '💡 Tipp' }).click();
  await expect(page.getByText(/^Ich würde .* ansagen\.$/)).toBeVisible();
  await shot(page, 'ansage');
  await move(page);
  await expect(page.locator('button.card.playable').first()).toBeVisible({ timeout: 20_000 });
  await shot(page, 'spiel');
  // Nichts ragt seitlich aus dem Bild.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await playGame([page]);
  await shot(page, 'ergebnis');
  await page.getByRole('button', { name: 'Nächstes Spiel' }).click();
  await expect(page.getByText('Spiel 2 von 7')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Spiel 2 von 7')).toBeVisible();
  await playGame([page]);
  await page.getByRole('button', { name: 'Punkteblatt' }).first().click();
  await expect(page.getByRole('dialog', { name: 'Punkteblatt' }).locator('tbody tr')).toHaveCount(1);
  // Alle sechs Spieler sind ohne seitliches Schieben zu sehen.
  expect(await page.locator('.st-sheet').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  await shot(page, 'punkteblatt');
  expect(errors).toEqual([]);
});

async function newPage(browser: Browser) {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL } = test.info().project.use;
  const ctx = await browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL });
  const page = await ctx.newPage();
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
  test(`online${secret ? ' am Server-Tisch (geheim)' : ''}: zwei Menschen und zwei Computer spielen ein Spiel`, async ({ browser }) => {
    const host = await newPage(browser);
    const guest = await newPage(browser);
    const both = [host.page, guest.page];
    const setup = JSON.stringify({ seats: 4, course: 'runter', top: 5 });
    await freshStart(host.page, {}, { ...PREFS, 'stiche.rules.v1': '1', 'doppelkopf.game.v1': 'stiche', 'stiche.setup.v1': setup });
    await host.page.getByRole('button', { name: 'Austeilen' }).click();
    const dlg = await openOnline(host.page, 'Till');
    if (secret) await dlg.getByRole('button', { name: /Der Server \(geheim\)/ }).click();
    await dlg.getByRole('button', { name: 'Tisch eröffnen' }).click();
    await expect(host.page.locator('.room-code')).toHaveText(/^[A-Z0-9]{6}$/);
    const code = (await host.page.locator('.room-code').textContent())!.trim();
    await freshStart(guest.page);
    const join = await openOnline(guest.page, 'Anna');
    await join.getByLabel('Spielcode').fill(code);
    await join.getByRole('button', { name: 'Beitreten' }).click();
    await expect(guest.page.getByRole('dialog', { name: `Stiche ansagen, Tisch ${code}` })).toBeVisible();
    await expect(host.page.locator('.lobby')).toContainText('Anna');
    await shot(host.page, `lobby${secret ? '-geheim' : ''}`);
    await host.page.getByRole('button', { name: 'Spiel starten' }).click();
    for (const p of both) {
      await expect(p.getByRole('heading', { name: 'Stiche ansagen' })).toBeVisible();
      await expect(p.locator('.online-chip')).toContainText(code);
      await expect(p.locator('.st-opps .seatinfo')).toHaveCount(3);
      await expect(p.locator('.hand .card')).toHaveCount(5);
    }
    await playGame(both);
    await shot(guest.page, 'online-ergebnis');
    await host.page.getByRole('button', { name: 'Nächstes Spiel' }).click();
    await expect(host.page.getByRole('button', { name: 'Warte auf Anna' })).toBeVisible();
    await guest.page.getByRole('button', { name: 'Nächstes Spiel' }).click();
    for (const p of both) await expect(p.getByText('Spiel 2 von 5')).toBeVisible();
    await guest.page.close();
    await host.page.getByRole('button', { name: 'Durch Computer ersetzen?' }).click();
    await expect(host.page.getByText(/Anna ist nicht verbunden, ein Computer spielt solange/)).toBeVisible();
    expect(host.errors).toEqual([]);
    expect(guest.errors).toEqual([]);
  });
