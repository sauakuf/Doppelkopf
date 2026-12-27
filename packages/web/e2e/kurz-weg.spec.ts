import { type Browser, type Page, expect, test } from '@playwright/test';
import { fastBots, freshStart } from './helpers';

/**
 * Online „Kurz weg“: Ein Mitspieler bittet über das Zahnrad-Menü, dass ein Computer für ihn spielt; der
 * Gastgeber stimmt zu, das Spiel läuft ohne ihn weiter, bis er „Ich bin zurück“ drückt. Danach umgekehrt.
 */
const serverUrl = 'http://127.0.0.1:8799';

/** Mit SHOTS=Ordner entstehen Bildschirmfotos (zum Anschauen, nicht Teil der Prüfung). */
const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
};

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

/** Spielt als Mensch weiter (gesund melden, Armut ablehnen, erste spielbare Karte anklicken), bis die Bedingung erfüllt ist. */
async function playByClick(page: Page, done: () => Promise<boolean>) {
  for (let i = 0; i < 400; i++) {
    if (await done()) return;
    const gesund = page.getByRole('button', { name: 'Gesund', exact: true });
    if (await gesund.isVisible().catch(() => false)) {
      await gesund.click({ timeout: 1000 }).catch(() => undefined);
      continue;
    }
    // Armut eines Computers: nicht mitnehmen.
    const decline = page.getByRole('dialog', { name: 'Armut mitnehmen?' }).getByRole('button', { name: 'Ablehnen' });
    if (await decline.isVisible().catch(() => false)) {
      await decline.click({ timeout: 1000 }).catch(() => undefined);
      continue;
    }
    const card = page.locator('button.card.playable').first();
    if (await card.isVisible().catch(() => false)) {
      // Auf dem Handy überdecken sich die Karten im Fächer: den Klick direkt an die Karte schicken.
      // Mit Zeitgrenze: Ist die Karte inzwischen gelegt (etwa die letzte des Spiels), gibt es keine spielbare mehr,
      // und ohne Grenze würde hier endlos auf eine gewartet.
      await card.evaluate((el: HTMLElement) => el.click(), undefined, { timeout: 1000 }).catch(() => undefined);
      continue;
    }
    await page.waitForTimeout(150);
  }
  expect(await done(), 'Spielende nicht erreicht').toBe(true);
}

/** Spiel aus: Die Abrechnung kommt gleich („Abrechnung zeigen“) oder ist schon offen („Nächste Runde“). */
async function gameOver(page: Page) {
  const shown = page.getByRole('button', { name: 'Abrechnung zeigen' }).or(page.getByRole('button', { name: 'Nächste Runde' }));
  return (await shown.count()) > 0;
}

async function askBrb(page: Page) {
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Kurz weg: Computer spielt für mich' }).click();
}

test('Kurz weg: Computer spielt nach Zustimmung für den Spieler, bis er zurück ist', async ({ browser }) => {
  // Zwei ganze Spiele, auf dem Handy langsamer.
  test.setTimeout(360_000);
  const host = await newPage(browser);
  const guest = await newPage(browser);
  await freshStart(host.page);
  const hostDlg = await openOnline(host.page, 'Till');
  await hostDlg.getByRole('button', { name: 'Tisch eröffnen' }).click();
  await expect(host.page.locator('.room-code')).toHaveText(/^[A-Z0-9]{6}$/);
  const code = (await host.page.locator('.room-code').textContent())!.trim();

  await freshStart(guest.page);
  const guestDlg = await openOnline(guest.page, 'Anna');
  await guestDlg.getByLabel('Spielcode').fill(code);
  await guestDlg.getByRole('button', { name: 'Beitreten' }).click();
  await expect(host.page.locator('.lobby')).toContainText('Anna');
  await host.page.getByRole('button', { name: 'Spiel starten' }).click();
  for (const p of [host.page, guest.page]) await expect(p.locator('.online-chip')).toContainText(code);
  // Alle sehen zuerst die Regeln des Tisches.
  for (const p of [host.page, guest.page]) await p.getByRole('button', { name: 'Los geht’s' }).click();

  // Die Computer ziehen am Gerät des Gastgebers: dort das Tempo stellen.
  await fastBots(host.page);

  // Anna muss kurz weg und fragt; Till stimmt zu.
  await askBrb(guest.page);
  await expect(guest.page.locator('.away-bar')).toContainText('Du hast gefragt');
  await expect(host.page.locator('.away-bar')).toContainText('Anna muss kurz weg');
  await shot(host.page, 'frage-gastgeber');
  await shot(guest.page, 'frage-gast');
  await host.page.locator('.away-bar').getByRole('button', { name: 'Einverstanden' }).click();
  await expect(guest.page.getByRole('button', { name: 'Ich bin zurück' })).toBeVisible();
  await expect(host.page.locator('.away-bar')).toContainText('Anna ist kurz weg');
  await shot(guest.page, 'vertreten-gast');

  // Till spielt das Spiel allein mit den Computern zu Ende; Anna muss nichts tun.
  await playByClick(host.page, () => gameOver(host.page));
  await expect.poll(() => gameOver(guest.page)).toBe(true);

  // Anna ist zurück: kein Computer mehr, der Hinweis verschwindet.
  await guest.page.getByRole('button', { name: 'Ich bin zurück' }).click();
  await expect(guest.page.locator('.away-bar')).toHaveCount(0);
  await expect(host.page.locator('.away-bar')).toHaveCount(0);

  // Jetzt muss Till kurz weg (Gastgeber am eigenen Gerät): Anna stimmt zu, im nächsten Spiel zieht der Computer für ihn.
  await askBrb(host.page);
  await guest.page.locator('.away-bar').getByRole('button', { name: 'Einverstanden' }).click();
  await expect(host.page.getByRole('button', { name: 'Ich bin zurück' })).toBeVisible();
  await shot(host.page, 'vertreten-gastgeber');
  // Till wird für „Weiter“ nicht gebraucht: Anna allein startet das nächste Spiel (die Abrechnung geht von selbst auf).
  await guest.page.getByRole('button', { name: 'Nächste Runde' }).first().click();
  // Neues Geben (nach Schmeißen bleibt die Nummer gleich): Die Abrechnung ist zu.
  await expect(guest.page.getByRole('button', { name: 'Nächste Runde' })).toHaveCount(0);
  // Beide Geräte haben das Spiel für den Jahresrückblick festgehalten, für Anna als vertreten (außer es wurde geschmissen).
  for (const [i, p] of [host.page, guest.page].entries()) {
    const [year] = await p.evaluate(() => JSON.parse(localStorage.getItem('doppelkopf.year.v1') ?? '[]') as { me: number; games: { k: string; bot?: number[] }[] }[]);
    expect(year!.me).toBe(i);
    expect(year!.games).toHaveLength(1);
    // Till hat sich schon vor „Weiter“ abgemeldet und kann deshalb ebenfalls darin stehen.
    if (year!.games[0]!.k !== 'kein') expect(year!.games[0]!.bot).toContain(1);
  }
  // Der Computer meldet für Till; Anna sieht den Hinweis.
  await expect(guest.page.locator('.away-bar')).toContainText('Till ist kurz weg');
  await shot(guest.page, 'spiel2-gast');
  try {
    await playByClick(guest.page, () => gameOver(guest.page));
  } catch (e) {
    // Bei einem Hänger: beide Seiten festhalten (landen bei den Testergebnissen).
    await host.page.screenshot({ path: test.info().outputPath('haenger-gastgeber.png') }).catch(() => undefined);
    await guest.page.screenshot({ path: test.info().outputPath('haenger-gast.png') }).catch(() => undefined);
    throw e;
  }
  await host.page.getByRole('button', { name: 'Ich bin zurück' }).click();
  await expect(host.page.locator('.away-bar')).toHaveCount(0);

  expect(host.errors).toEqual([]);
  expect(guest.errors).toEqual([]);
});
