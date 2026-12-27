import { type Browser, type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Testserver aus playwright.config.ts (e2e/dev-server-runner.mjs). */
const serverUrl = 'http://127.0.0.1:8799';

/** Mit SHOTS=Ordner entstehen Bildschirmfotos (zum Anschauen, nicht Teil der Prüfung). */
const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
};

const storage = (deck = 'franzoesisch', setup = {}) => ({
  'schafkopf.rules.v1': '1',
  'skat.prefs.v1': JSON.stringify({ v: 2, deck, tempo: 'schnell' }),
  'schafkopf.setup.v1': JSON.stringify({ rounds: 1, levels: ['leicht', 'leicht', 'leicht'], rules: { allPass: 'ramsch' }, ...setup }),
});

/** Ein Schritt als Mensch: „Weiter“ sagen oder die erste erlaubte Karte legen. */
async function step(page: Page): Promise<boolean> {
  const pass = page.locator('.bid-panel').getByRole('button', { name: 'Weiter', exact: true });
  if (await pass.isVisible()) return pass.click({ timeout: 2000 }).then(() => true, () => false);
  const card = page.locator('.skat-hand button.card.playable').first();
  // Direkt aufs Element statt mit der Taste: Die träfe nach der letzten Karte schon „Nächstes Spiel“.
  if (await card.isVisible()) return card.dispatchEvent('click', undefined, { timeout: 2000 }).then(() => true, () => false);
  return false;
}

async function playUntilResult(pages: Page[], onStep?: (i: number) => Promise<void>) {
  for (let i = 0; i < 800; i++) {
    if ((await Promise.all(pages.map((p) => p.locator('.skat-result').isVisible()))).every(Boolean)) return;
    await onStep?.(i);
    let moved = false;
    for (const p of pages) moved = (await step(p)) || moved;
    if (!moved) await pages[0]!.waitForTimeout(50);
  }
  throw new Error('Spielende nicht erreicht');
}

test('Schafkopf: in der Spielauswahl, ein ganzes Spiel, Spielliste, Spielstand bleibt', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const { 'schafkopf.rules.v1': _, ...first } = storage();
  await freshStart(page, {}, first);
  await page.getByRole('button', { name: 'Spiel wechseln' }).click();
  await page.getByRole('group', { name: 'Spiele' }).getByRole('button', { name: /^Schafkopf/ }).click();
  // Beim ersten Mal kommen die Regeln, dann die Einstellungen der Runde.
  await expect(page.getByRole('dialog', { name: 'Schafkopf: die Regeln' })).toBeVisible();
  await shot(page, 'regeln');
  await page.getByRole('button', { name: 'Alles klar' }).click();
  await shot(page, 'neue-runde');
  await page.getByRole('button', { name: 'Mischen und geben' }).click();
  await expect(page.getByRole('heading', { name: 'Schafkopf' })).toBeVisible();
  await expect(page.locator('.skat-hand button.card')).toHaveCount(8);
  await expect(page.locator('.opp')).toHaveCount(3);
  await page.reload();
  await expect(page.locator('.skat-hand button.card')).toHaveCount(8);
  await playUntilResult([page], async (i) => {
    if (i === 14) await shot(page, 'spiel');
  });
  await shot(page, 'ergebnis');
  await expect(page.locator('.skat-result')).toContainText(/gewinn|verlier|Durchmarsch/);
  await page.getByRole('button', { name: 'Nächstes Spiel' }).click();
  await expect(page.getByText('Spiel 2 von 4')).toBeVisible();
  await page.getByRole('button', { name: 'Spielliste' }).first().click();
  await expect(page.getByRole('dialog', { name: 'Spielliste' }).locator('tbody tr')).toHaveCount(1);
  await shot(page, 'spielliste');
  expect(errors).toEqual([]);
});

test('Schafkopf: Solo mit Tout ansagen, deutsches Blatt, Tipp', async ({ page }) => {
  await freshStart(page, {}, { ...storage('deutsch', { rounds: 4 }), 'doppelkopf.game.v1': 'schafkopf' });
  await page.getByRole('button', { name: 'Mischen und geben' }).click();
  const panel = page.locator('.bid-panel');
  await expect(panel).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: '💡 Tipp' }).click();
  await expect(page.getByText(/^Ich würde /)).toBeVisible();
  await shot(page, 'ansagen-deutsch');
  await panel.getByRole('checkbox', { name: /^Tout/ }).check();
  // Der Tipp wählt sein Spiel schon vor. Ist es das Eichel-Solo, nähme ein Klick die Wahl zurück.
  const solo = panel.getByRole('button', { name: 'Eichel-Solo', exact: true });
  if ((await solo.getAttribute('aria-pressed')) !== 'true') await solo.click();
  await panel.getByRole('button', { name: 'Eichel-Solo Tout ansagen' }).click();
  await expect(page.locator('.contract')).toContainText('Du spielst Eichel-Solo Tout');
  await playUntilResult([page], async (i) => {
    if (i === 10) await shot(page, 'solo-deutsch');
  });
  await expect(page.locator('.skat-result')).toContainText('Tout ×2');
});

test('Schafkopf: Übungsspiel aus den Regeln, mit Erklärungen bis zum Ende', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const { 'schafkopf.rules.v1': _, ...first } = storage();
  await freshStart(page, {}, { ...first, 'doppelkopf.game.v1': 'schafkopf' });
  await page.getByRole('button', { name: 'Übungsspiel starten' }).click();
  const hint = page.locator('.practice-hint');
  await expect(hint).toContainText('Zähl zuerst deine Trümpfe');
  await shot(page, 'uebung-ansagen');
  await page.getByRole('button', { name: 'Ruf Karo Ass' }).click();
  await page.getByRole('button', { name: 'Rufspiel auf Karo Ass ansagen' }).click();
  // Immer dem Vorschlag folgen; nach fremden Stichen wartet das Spiel auf „Weiter“.
  for (let i = 0; i < 400 && !(await page.locator('.skat-result').isVisible()); i++) {
    const next = hint.getByRole('button', { name: 'Weiter' });
    const card = page.locator('.skat-hand button.card.tip');
    if (await next.isVisible()) {
      await shot(page, 'uebung-stich');
      await next.dispatchEvent('click');
    } else if (await card.isVisible()) {
      await shot(page, `uebung-${await page.locator('.skat-hand button.card').count()}`);
      await card.dispatchEvent('click');
    } else await page.waitForTimeout(50);
  }
  await expect(page.locator('.skat-result')).toContainText('Dein Partner war Vroni.');
  await shot(page, 'uebung-ende');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Zum richtigen Spiel' }).click();
  await expect(page.getByRole('dialog', { name: 'Neue Runde Schafkopf' })).toBeVisible();
  expect(errors).toEqual([]);
});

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

async function newPage(browser: Browser) {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL } = test.info().project.use;
  const ctx = await browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return { page, errors };
}

for (const secret of [false, true])
  test(`Schafkopf online${secret ? ' am Server-Tisch (geheim)' : ''}: zwei Menschen und zwei Computer spielen ein Spiel`, async ({ browser }) => {
    const host = await newPage(browser);
    const guest = await newPage(browser);
    const both = [host.page, guest.page];
    await freshStart(host.page, {}, { ...storage(), 'doppelkopf.game.v1': 'schafkopf' });
    await host.page.getByRole('button', { name: 'Mischen und geben' }).click();
    const hostDlg = await openOnline(host.page, 'Till');
    if (secret) await hostDlg.getByRole('button', { name: /Der Server \(geheim\)/ }).click();
    await hostDlg.getByRole('button', { name: 'Tisch eröffnen' }).click();
    await expect(host.page.locator('.room-code')).toHaveText(/^[A-Z0-9]{6}$/);
    const code = (await host.page.locator('.room-code').textContent())!.trim();

    await freshStart(guest.page);
    const guestDlg = await openOnline(guest.page, 'Anna');
    await guestDlg.getByLabel('Spielcode').fill(code);
    await guestDlg.getByRole('button', { name: 'Beitreten' }).click();
    await expect(guest.page.getByRole('dialog', { name: `Schafkopf-Tisch ${code}` })).toBeVisible();
    await expect(host.page.locator('.lobby')).toContainText('Anna');
    await shot(host.page, `lobby${secret ? '-geheim' : ''}`);
    await host.page.getByRole('button', { name: 'Spiel starten' }).click();
    for (const p of both) {
      await expect(p.locator('.skat-hand button.card')).toHaveCount(8);
      await expect(p.locator('.online-chip')).toContainText(code);
    }
    await expect(guest.page.locator('.opp').filter({ hasText: 'Till' })).toHaveCount(1);
    await playUntilResult(both);
    await host.page.getByRole('button', { name: 'Nächstes Spiel' }).click();
    await expect(host.page.getByRole('button', { name: 'Warte auf Anna' })).toBeVisible();
    await guest.page.getByRole('button', { name: 'Nächstes Spiel' }).click();
    for (const p of both) await expect(p.getByText('Spiel 2 von 4')).toBeVisible();
    await guest.page.close();
    await host.page.getByRole('button', { name: 'Durch Computer ersetzen?' }).click();
    await expect(host.page.getByText(/Anna ist nicht verbunden, ein Computer spielt solange/)).toBeVisible();
    expect(host.errors).toEqual([]);
    expect(guest.errors).toEqual([]);
  });
