import { type Browser, type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

const serverUrl = 'http://127.0.0.1:8799';
const PREFS = { 'skat.prefs.v1': JSON.stringify({ tempo: 'schnell' }) };
const storage = { 'romme.rules.v1': '1', ...PREFS };

/** Mit SHOTS=Ordner entstehen Bildschirmfotos (zum Anschauen, nicht Teil der Prüfung). */
const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
};
const next = (p: Page) => p.getByRole('button', { name: 'Nächstes Spiel' });
const wide = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Ein Schritt als Mensch: nach dem Tipp spielen, damit auch ausgelegt und angelegt wird. Liefert, was gemacht wurde. */
async function step(p: Page): Promise<string> {
  // Klick direkt auf das Element: Auf dem Handy überdecken sich die Karten.
  const press = async (sel: string) => {
    const l = p.locator(sel).first();
    return (await l.isVisible()) && l.dispatchEvent('click', undefined, { timeout: 2000 }).then(() => true, () => false);
  };
  if (!(await p.locator('.mau-buttons').isVisible())) return '';
  if (await press('.mau-buttons button:has-text("Vom Stapel ziehen")')) return 'ziehen';
  if (await press('.mau-buttons button:text-matches("(Vorn|Hinten) anlegen")')) return 'anlegen';
  if (!(await press('.tipbar button'))) return '';
  const tip = (await p.locator('.tipbar .small').textContent({ timeout: 1000 }).catch(() => '')) ?? '';
  while (await press('.romme-hand button.card.tip:not(.picked)'));
  if (/ auslegen/.test(tip)) return (await press('.mau-buttons button.primary:enabled')) ? 'auslegen' : '';
  if (/ (anlegen|tauschen)/.test(tip)) return (await press('.romme-meld.can.tip')) ? 'anlegen' : '';
  return (await press('.mau-buttons button:enabled:has-text("Abwerfen")')) ? 'abwerfen' : '';
}

test('Rommé gegen Computer: aus der Spielauswahl, ein ganzes Spiel, der Stand bleibt nach dem Neuladen', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Immer dieselben Karten: So legt man selbst aus, und es liegt am Ende viel auf dem Tisch.
  await page.addInitScript(() => {
    const random = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (a) => (a instanceof Uint32Array ? a.fill(12) : random(a));
  });
  await freshStart(page, {}, PREFS);
  await page.getByRole('button', { name: 'Spiel wechseln' }).click();
  await page.getByRole('group', { name: 'Spiele' }).getByRole('button', { name: /^Rommé/ }).click();
  await expect(page.getByRole('dialog', { name: 'So geht Rommé' })).toBeVisible();
  await shot(page, 'romme-regeln');
  await page.getByRole('button', { name: 'Verstanden' }).click();
  const setup = page.getByRole('dialog', { name: 'Neue Partie Rommé' });
  await setup.getByRole('combobox', { name: /^Spieler am Tisch/ }).selectOption('6');
  await shot(page, 'romme-setup');
  await setup.getByRole('button', { name: 'Austeilen' }).click();
  await expect(page.locator('.mau-opps .opp')).toHaveCount(5);
  await expect(page.locator('.romme-hand button.card')).toHaveCount(13);

  const done = new Set<string>();
  for (let i = 0; i < 1500 && !(await next(page).isVisible()); i++) {
    const did = await step(page);
    if (did === 'auslegen') await shot(page, 'romme-tisch');
    done.add(did);
    if (!did) await page.waitForTimeout(40);
  }
  await expect(next(page)).toBeVisible();
  for (const what of ['ziehen', 'auslegen', 'anlegen', 'abwerfen']) expect([...done]).toContain(what);
  await shot(page, 'romme-ende');
  expect(await wide(page)).toBeLessThanOrEqual(0);
  const text = await page.locator('.skat-result').innerText();
  await page.reload();
  expect(await page.locator('.skat-result').innerText()).toBe(text);
  await next(page).click();
  await expect(page.getByText('Spiel 2 von 5')).toBeVisible();
  expect(errors).toEqual([]);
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
  await page.getByRole('button', { name: 'Online spielen' }).click();
  const dlg = page.getByRole('dialog', { name: /online spielen/i });
  await dlg.getByLabel('Dein Name').fill(name);
  await dlg.getByRole('button', { name: /Über eigenen Server/ }).click();
  await dlg.getByLabel('Serveradresse').fill(serverUrl);
  return dlg;
}

for (const secret of [false, true])
  test(`Rommé online${secret ? ' am Server-Tisch (geheim)' : ''}: zwei Menschen und ein Computer`, async ({ browser }) => {
    const host = await newPage(browser);
    const guest = await newPage(browser);
    const both = [host.page, guest.page];
    await freshStart(host.page, {}, { ...storage, 'doppelkopf.game.v1': 'romme' });
    await host.page.getByRole('button', { name: 'Austeilen' }).click();
    const dlg = await openOnline(host.page, 'Till');
    if (secret) await dlg.getByRole('button', { name: /Der Server \(geheim\)/ }).click();
    await dlg.getByRole('button', { name: 'Tisch eröffnen' }).click();
    await expect(host.page.locator('.room-code')).toHaveText(/^[A-Z0-9]{6}$/);
    const code = (await host.page.locator('.room-code').textContent())!.trim();
    await freshStart(guest.page, {}, PREFS);
    const join = await openOnline(guest.page, 'Anna');
    await join.getByLabel('Spielcode').fill(code);
    await join.getByRole('button', { name: 'Beitreten' }).click();
    await expect(guest.page.getByRole('dialog', { name: `Rommé-Tisch ${code}` })).toBeVisible();
    await expect(host.page.locator('.lobby')).toContainText('Anna');
    await host.page.getByLabel('Spieler am Tisch').selectOption('3');
    await shot(host.page, `romme-lobby${secret ? '-geheim' : ''}`);
    await host.page.getByRole('button', { name: 'Spiel starten' }).click();
    for (const p of both) {
      await expect(p.getByRole('heading', { name: 'Rommé' })).toBeVisible();
      await expect(p.locator('.mau-opps .opp')).toHaveCount(2);
    }
    // Ohne Tipps: Jeder zieht und wirft die erste Karte ab, bis der Computer fertig ist.
    const simple = async (p: Page) => {
      for (const sel of ['.mau-buttons button:has-text("Vom Stapel ziehen")', '.mau-buttons button:enabled:has-text("Abwerfen")', '.romme:has(.mau-buttons) .romme-hand button.card:not(.picked)']) {
        const l = p.locator(sel).first();
        if (await l.isVisible()) return l.dispatchEvent('click', undefined, { timeout: 2000 }).catch(() => undefined);
      }
    };
    for (let i = 0; i < 1500 && !((await next(host.page).isVisible()) && (await next(guest.page).isVisible())); i++) {
      for (const p of both) await simple(p);
      await host.page.waitForTimeout(30);
    }
    await shot(guest.page, 'romme-online-ergebnis');
    await next(host.page).click();
    await expect(host.page.getByRole('button', { name: 'Warte auf Anna' })).toBeVisible();
    await next(guest.page).click();
    for (const p of both) await expect(p.getByText('Spiel 2 von 5')).toBeVisible();
    await guest.page.close();
    await host.page.getByRole('button', { name: 'Durch Computer ersetzen?' }).click();
    await expect(host.page.getByText(/Anna ist nicht verbunden, ein Computer spielt solange/)).toBeVisible();
    expect([...host.errors, ...guest.errors]).toEqual([]);
  });
