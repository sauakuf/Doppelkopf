import { type Browser, type Page, expect, test } from '@playwright/test';
import { freshStart, playUntil } from './helpers';

/** Während der Abrechnung schreiben: Sie verdeckt den Chat am Tisch. Wer möchte, schaltet ihn in ihr ein (Standard aus). */
async function open(browser: Browser, name: string, reportChat?: boolean) {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL } = test.info().project.use;
  const page = await (await browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL })).newPage();
  await freshStart(page, reportChat === undefined ? {} : { reportChat });
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Mit anderen spielen' }).click();
  await page.getByRole('button', { name: 'Online spielen' }).click();
  const dlg = page.getByRole('dialog', { name: /online spielen/i });
  await dlg.getByLabel('Dein Name').fill(name);
  await dlg.getByRole('button', { name: /Über eigenen Server/ }).click();
  await dlg.getByLabel('Serveradresse').fill('http://127.0.0.1:8799');
  return { page, dlg };
}

test('Chat in der Abrechnung', async ({ browser }) => {
  const { page: host, dlg } = await open(browser, 'Till', true);
  await dlg.getByRole('button', { name: 'Tisch eröffnen' }).click();
  await expect(host.locator('.room-code')).toHaveText(/^[A-Z0-9]{6}$/);
  const code = (await host.locator('.room-code').textContent())!.trim();
  const { page: guest, dlg: join } = await open(browser, 'Anna');
  await join.getByLabel('Spielcode').fill(code);
  await join.getByRole('button', { name: 'Beitreten' }).click();
  await expect(host.locator('.lobby')).toContainText('Anna');
  await host.getByRole('button', { name: 'Spiel starten' }).click();
  for (const p of [host, guest]) await p.getByRole('button', { name: 'Los geht’s' }).click();

  const next = (p: Page) => p.getByRole('button', { name: 'Nächste Runde' });
  const chat = (p: Page) => p.locator('.chat.in-dialog');
  await Promise.all([host, guest].map((p) => playUntil(p, () => next(p).isVisible(), 2000)));

  // Ohne Einstellung steht kein Chat in der Abrechnung.
  await expect(chat(guest)).toHaveCount(0);

  // Till ist fertig und wartet, Anna liest noch: Till schreibt, Anna sieht es danach am Tisch.
  await next(host).click();
  await chat(host).getByLabel('Nachricht').fill('Schönes Spiel!');
  await chat(host).getByRole('button', { name: 'Senden' }).click();
  await expect(chat(host).locator('li').last()).toHaveText('Du Schönes Spiel!');
  if (process.env.SHOTS) await guest.screenshot({ path: `${process.env.SHOTS}/ohne-${test.info().project.name}.png` });

  // Till tippt noch, während das nächste Spiel beginnt: Text und Cursor wandern mit an den Tisch.
  await chat(host).getByLabel('Nachricht').pressSequentially('Moment');
  await next(guest).click();
  await expect(chat(host)).toBeHidden();
  const input = host.locator('.sidecol .chat').getByLabel('Nachricht');
  await expect(input).toHaveValue('Moment');
  await expect(input).toBeFocused();
  await expect(guest.locator('.sidecol .chat li').last()).toHaveText('Till Schönes Spiel!');
  await host.keyboard.type(' noch');
  await host.keyboard.press('Enter');
  await expect(guest.locator('.sidecol .chat li').last()).toHaveText('Till Moment noch');

  // Der Schalter in den Einstellungen.
  await guest.getByLabel('Menü und Einstellungen').click();
  await guest.getByRole('button', { name: 'Einstellungen', exact: true }).click();
  await guest.getByLabel('Einstellung suchen').fill('chat');
  const box = guest.getByRole('checkbox', { name: /Chat auch in der Abrechnung/ });
  await expect(box).not.toBeChecked();
  if (process.env.SHOTS) await guest.screenshot({ path: `${process.env.SHOTS}/schalter-${test.info().project.name}.png` });
  await box.check();
  await expect(box).toBeChecked();
});
