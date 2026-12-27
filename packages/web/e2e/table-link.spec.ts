import { type Browser, type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Link zum Tisch: Der Testserver liefert wie der Worker auch die App aus. */
const serverUrl = 'http://127.0.0.1:8799';

const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
};

async function newPage(browser: Browser, serviceWorkers: 'allow' | 'block' = 'allow') {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL } = test.info().project.use;
  const ctx = await browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL, serviceWorkers });
  // Ohne Teilen-Menü landet die Einladung in der Zwischenablage; der Test liest sie hier mit.
  await ctx.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => void ((window as { copied?: string }).copied = t) } });
  });
  return ctx.newPage();
}

/** Till eröffnet einen Tisch und teilt den Link. */
async function openTable(browser: Browser, secret: boolean, game?: string) {
  const host = await newPage(browser);
  await freshStart(host, {}, game ? { 'doppelkopf.game.v1': game, 'schwimmen.rules.v1': '1' } : {}, serverUrl);
  if (game) await host.getByRole('button', { name: 'Austeilen' }).click();
  await host.getByLabel('Menü und Einstellungen').click();
  await host.getByRole('button', { name: 'Mit anderen spielen' }).click();
  await host.getByRole('button', { name: 'Online spielen' }).click();
  const dlg = host.getByRole('dialog', { name: /online spielen/i });
  await dlg.getByLabel('Dein Name').fill('Till');
  await dlg.getByRole('button', { name: /Über eigenen Server/ }).click();
  if (secret) await dlg.getByRole('button', { name: /Der Server \(geheim\)/ }).click();
  await dlg.getByRole('button', { name: 'Tisch eröffnen' }).click();
  await expect(host.locator('.room-code')).toHaveText(/^[A-Z0-9]{6}$/);
  const code = (await host.locator('.room-code').textContent())!.trim();
  await shot(host, 'warteraum');
  await host.getByRole('button', { name: 'Link teilen' }).click();
  const text = await host.evaluate(() => (window as { copied?: string }).copied!);
  const link = /https?:\S+/.exec(text)![0];
  expect(link).toContain(`/?tisch=${code}`);
  return { host, code, link };
}

for (const [secret, game] of [[false, undefined], [true, undefined], [true, 'schwimmen']] as const)
  test(`Über den Link an den Tisch${secret ? ' (Server spielt)' : ''}${game ? `, ${game}` : ''}: nur der Name, auch nach dem Neuladen`, async ({ browser }) => {
    test.setTimeout(60_000);
    const { host, code, link } = await openTable(browser, secret, game);
    const guest = await newPage(browser);
    await guest.goto(link);
    const dlg = guest.getByRole('dialog', { name: `Einladung an Tisch ${code}` });
    await expect(dlg.getByRole('button', { name: 'An den Tisch' })).toBeDisabled();
    await shot(guest, 'link-name');
    await dlg.getByLabel('Dein Name').fill('Anna');
    await dlg.getByRole('button', { name: 'An den Tisch' }).click();
    await expect(guest.getByText(/Du bist verbunden/)).toBeVisible();
    await expect(host.locator('.lobby')).toContainText('Anna');
    // Neu laden: derselbe Platz, ohne etwas einzugeben.
    await guest.reload();
    await expect(guest.getByText(/Du bist verbunden/)).toBeVisible();
    await expect(host.locator('.lobby li', { hasText: 'Anna' })).toHaveCount(1);
    await host.getByRole('button', { name: 'Spiel starten' }).click();
    await expect(guest.locator('.online-chip')).toContainText(code);
  });

test('Das Spiel läuft schon: über den Link kann man gleich zuschauen', async ({ browser }) => {
  test.setTimeout(60_000);
  const { host, code, link } = await openTable(browser, true, 'schwimmen');
  const anna = await newPage(browser);
  await freshStart(anna, {}, { 'doppelkopf.online.v1': JSON.stringify({ name: 'Anna' }) }, link);
  await expect(host.locator('.lobby')).toContainText('Anna');
  await host.getByRole('button', { name: 'Spiel starten' }).click();
  await expect(anna.locator('.online-chip')).toContainText(code);
  const ben = await newPage(browser);
  await freshStart(ben, {}, { 'doppelkopf.online.v1': JSON.stringify({ name: 'Ben' }) }, link);
  await expect(ben.getByRole('dialog', { name: 'Das Spiel läuft schon' })).toBeVisible();
  await shot(ben, 'link-laeuft-schon');
  // Zwei Computerplätze sind frei: Ben wartet auf das nächste Geben und schaut bis dahin zu.
  await ben.getByRole('button', { name: 'Bis dahin zuschauen' }).click();
  await expect(ben.locator('.away-bar')).toContainText('Du bist beim nächsten Geben dabei.');
  await expect(ben.getByText('Du schaust zu.')).toBeVisible();
  await expect(ben.getByLabel('Karten zeigen')).toBeVisible();
  await expect(host.getByText(/Schaut zu: Ben/)).toBeVisible();
});

test('Der Tisch ist zu: klarer Hinweis statt Fehlermeldung, danach geht es normal weiter', async ({ browser }) => {
  const { host, link } = await openTable(browser, true);
  await host.getByRole('button', { name: 'Tisch schließen' }).click();
  const guest = await newPage(browser);
  await freshStart(guest, {}, { 'doppelkopf.online.v1': JSON.stringify({ name: 'Anna' }) }, link);
  await expect(guest.getByText(/Dieser Tisch ist nicht offen/)).toBeVisible();
  await shot(guest, 'link-zu');
  await guest.getByRole('button', { name: 'Schließen' }).click();
  await expect(guest.locator('.info')).toContainText('Runde 1 von');
  expect(new URL(guest.url()).search).toBe('');
});

test('Eine späte Antwort des Servers löscht den getippten Namen nicht', async ({ browser }) => {
  // Ohne Service Worker, sonst ginge die Anfrage an `route` vorbei.
  const page = await newPage(browser, 'block');
  let answer = () => {};
  const held = new Promise<void>((r) => (answer = r));
  await page.route('**/server-info', async (route) => {
    await held;
    await route.continue();
  });
  await freshStart(page, {}, {}, serverUrl);
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Mit anderen spielen' }).click();
  await page.getByRole('button', { name: 'Online spielen' }).click();
  const dlg = page.getByRole('dialog', { name: /online spielen/i });
  await dlg.getByLabel('Dein Name').fill('Till');
  answer();
  await expect(dlg.getByLabel('Serveradresse')).toHaveValue(serverUrl);
  await expect(dlg.getByLabel('Dein Name')).toHaveValue('Till');
});
