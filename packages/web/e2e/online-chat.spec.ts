import { type Browser, type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Tischchat am Online-Tisch: Was einer schreibt, sehen alle; wer neu lädt, bekommt den Verlauf wieder. */
const serverUrl = 'http://127.0.0.1:8799';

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

async function say(page: Page, text: string) {
  const chat = page.getByRole('region', { name: 'Chat' });
  await chat.getByLabel('Nachricht').fill(text);
  await chat.getByRole('button', { name: 'Senden' }).click();
}

for (const secret of [false, true])
  test(`Online-Chat${secret ? ' am Server-Tisch' : ''}: Nachrichten kommen bei allen an`, async ({ browser }) => {
    test.setTimeout(60_000);
    const host = await newPage(browser);
    const guest = await newPage(browser);
    await freshStart(host.page);
    const hostDlg = await openOnline(host.page, 'Till');
    if (secret) await hostDlg.getByRole('button', { name: /Der Server \(geheim\)/ }).click();
    await hostDlg.getByRole('button', { name: 'Tisch eröffnen' }).click();
    await expect(host.page.locator('.room-code')).toHaveText(/^[A-Z0-9]{6}$/);
    const code = (await host.page.locator('.room-code').textContent())!.trim();

    await freshStart(guest.page);
    const guestDlg = await openOnline(guest.page, 'Anna');
    await guestDlg.getByLabel('Spielcode').fill(code);
    await guestDlg.getByRole('button', { name: 'Beitreten' }).click();
    await expect(host.page.locator('.lobby')).toContainText('Anna');
    await host.page.getByRole('button', { name: 'Spiel starten' }).click();
    for (const p of [host.page, guest.page]) {
      await expect(p.locator('.online-chip')).toContainText(code);
      await p.getByRole('button', { name: 'Los geht’s' }).click();
    }

    const hostChat = host.page.getByRole('region', { name: 'Chat' });
    const guestChat = guest.page.getByRole('region', { name: 'Chat' });
    // Online gibt es keine ausgedachten Sprüche der Computer.
    await expect(hostChat.locator('li')).toHaveCount(0);

    await say(host.page, 'Servus Anna!');
    await expect(guestChat.locator('li').last()).toHaveText('Till Servus Anna!');
    await expect(hostChat.locator('li').last()).toHaveText('Du Servus Anna!');

    await say(guest.page, 'Hallo Till');
    await expect(hostChat.locator('li').last()).toHaveText('Anna Hallo Till');
    await expect(guestChat.locator('li').last()).toHaveText('Du Hallo Till');
    await expect(guestChat.locator('li')).toHaveCount(2);
    if (process.env.SHOTS) {
      await host.page.screenshot({ path: `${process.env.SHOTS}/chat-gastgeber${secret ? '-geheim' : ''}.png` });
      await guest.page.screenshot({ path: `${process.env.SHOTS}/chat-gast${secret ? '-geheim' : ''}.png` });
    }

    // Neu laden und mit demselben Code wieder beitreten: Anna sieht den Verlauf wieder.
    await guest.page.reload();
    const again = await openOnline(guest.page, 'Anna');
    await again.getByLabel('Spielcode').fill(code);
    await again.getByRole('button', { name: 'Beitreten' }).click();
    await expect(guest.page.locator('.online-chip')).toContainText(code);
    const go = guest.page.getByRole('button', { name: 'Los geht’s' });
    if (await go.isVisible({ timeout: 2000 }).catch(() => false)) await go.click();
    await expect(guestChat.locator('li')).toHaveCount(2);
    await expect(guestChat.locator('li').first()).toHaveText('Till Servus Anna!');

    // Der Emoji-Knopf steht rechts neben der eigenen Sitzanzeige, die Auswahl bleibt im Bild.
    // Auf dem Handy liegt der Chat unter dem Tisch: zurück nach oben.
    await host.page.evaluate(() => window.scrollTo(0, 0));
    const bar = (await host.page.locator('.me-head .seatinfo').boundingBox())!;
    const emoji = host.page.getByRole('button', { name: 'Emoji schicken' });
    const btn = (await emoji.boundingBox())!;
    expect(btn.x).toBeGreaterThanOrEqual(bar.x + bar.width);
    expect(Math.abs(btn.y + btn.height / 2 - (bar.y + bar.height / 2))).toBeLessThan(4);
    await emoji.click();
    await expect(host.page.locator('.emoji-grid')).toBeInViewport({ ratio: 1 });
    if (process.env.SHOTS) await host.page.screenshot({ path: `${process.env.SHOTS}/emoji-${test.info().project.name}${secret ? '-geheim' : ''}.png` });
    // Auch auf dem Handy quer, wo die Sitzanzeige ganz links steht.
    const size = host.page.viewportSize()!;
    await host.page.setViewportSize({ width: 740, height: 360 });
    await expect(host.page.locator('.emoji-grid')).toBeInViewport({ ratio: 1 });
    if (process.env.SHOTS) await host.page.screenshot({ path: `${process.env.SHOTS}/emoji-quer.png` });
    await host.page.setViewportSize(size);
    await host.page.locator('.emoji-grid button').first().click();
    await expect(guest.page.locator('.opp .seat-emoji')).toBeVisible();

    // Der Tisch gibt niemandem Tipps: Die beiden Tipp-Einstellungen sind ausgegraut.
    await host.page.getByLabel('Menü und Einstellungen').click();
    await host.page.getByRole('button', { name: 'Einstellungen', exact: true }).click();
    await host.page.getByLabel('Einstellung suchen').fill('legeempfehlung');
    await expect(host.page.getByRole('checkbox', { name: /Tipp-Knopf beim Spielen/ })).toBeDisabled();
    await expect(host.page.getByRole('checkbox', { name: /Tipps vom Computer/ })).toBeDisabled();
    if (process.env.SHOTS) await host.page.screenshot({ path: `${process.env.SHOTS}/tipps-${test.info().project.name}${secret ? '-geheim' : ''}.png` });

    expect(host.errors).toEqual([]);
    expect(guest.errors).toEqual([]);
  });
