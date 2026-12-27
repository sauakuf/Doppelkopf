import { type Browser, type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Bauernskat online über den Testserver: Till eröffnet, Anna kommt aus dem Doppelkopf dazu, sie spielen ein ganzes Spiel. */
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

for (const secret of [false, true])
  test(`Bauernskat online${secret ? ' am Server-Tisch (geheim)' : ''}: zwei Menschen spielen ein Spiel mit Kontra`, async ({ browser }) => {
    const host = await newPage(browser);
    const guest = await newPage(browser);
    const both = [host.page, guest.page];
    await freshStart(host.page, {}, { 'skat.tutorial.v1': '1', 'doppelkopf.game.v1': 'bauernskat' });
    await host.page.getByRole('button', { name: 'Austeilen' }).click();
    const hostDlg = await openOnline(host.page, 'Till');
    if (secret) await hostDlg.getByRole('button', { name: /Der Server \(geheim\)/ }).click();
    await hostDlg.getByRole('button', { name: 'Tisch eröffnen' }).click();
    await expect(host.page.locator('.room-code')).toHaveText(/^[A-Z0-9]{6}$/);
    const code = (await host.page.locator('.room-code').textContent())!.trim();
    const start = host.page.getByRole('button', { name: 'Spiel starten' });
    await expect(start).toBeDisabled();

    await freshStart(guest.page);
    const guestDlg = await openOnline(guest.page, 'Anna');
    await guestDlg.getByLabel('Spielcode').fill(code);
    await guestDlg.getByRole('button', { name: 'Beitreten' }).click();
    await expect(guest.page.getByRole('dialog', { name: `Bauernskat-Tisch ${code}` })).toBeVisible();
    await expect(host.page.locator('.lobby')).toContainText('Anna');
    await shot(host.page, `lobby${secret ? '-geheim' : ''}`);
    await start.click();

    for (const p of both) {
      await expect(p.getByRole('heading', { name: 'Bauernskat' })).toBeVisible();
      await expect(p.locator('.online-chip')).toContainText(code);
      // Vor der Ansage sind je Spieler nur vier Karten offen.
      await expect(p.locator('.stacks').first().getByRole('img', { name: 'verdeckt' })).toHaveCount(4);
    }
    await expect(host.page.locator('.opp')).toContainText('Anna');
    await expect(guest.page.locator('.opp')).toContainText('Till');

    // Wer ansagt, hängt vom Geber ab.
    const grand = (p: Page) => p.locator('.declare-panel').getByRole('button', { name: 'Grand' });
    await expect(grand(host.page).or(host.page.getByText('Anna überlegt'))).toBeVisible();
    const [declarer, other] = (await grand(host.page).isVisible()) ? [host.page, guest.page] : [guest.page, host.page];
    await shot(declarer, 'ansage');
    await grand(declarer).click();
    await expect(declarer.getByText(/kann noch Kontra sagen/)).toBeVisible();
    await expect(declarer.locator('.stacks.mine button.card.playable')).toHaveCount(0);
    await other.getByRole('button', { name: 'Kontra', exact: true }).click();
    await expect(declarer.locator('.badge.kontra')).toBeVisible();

    const done = async (p: Page) => p.locator('.skat-result').isVisible();
    for (let i = 0; i < 800 && !((await done(host.page)) && (await done(guest.page))); i++) {
      if (i === 12) for (const [n, p] of both.entries()) await shot(p, `tisch-${n ? 'gast' : 'gastgeber'}`);
      let moved = false;
      for (const p of both) {
        const card = p.locator('.stacks.mine button.card.playable').first();
        // Die letzte Karte legt sich von selbst. Ein Enter genau dann träfe schon „Nächstes Spiel“.
        const left = await p.locator('.stacks.mine').locator('button.card, .under').count();
        if (left > 1 && (await card.isVisible())) moved = await card.press('Enter', { timeout: 2000 }).then(() => true, () => false);
      }
      if (!moved) await host.page.waitForTimeout(50);
    }
    for (const p of both) await expect(p.locator('.skat-result')).toContainText(/Grand/);
    await shot(guest.page, 'ergebnis');

    // Weiter erst, wenn beide bereit sind.
    await host.page.getByRole('button', { name: 'Nächstes Spiel' }).click();
    await expect(host.page.getByRole('button', { name: 'Warte auf Anna' })).toBeVisible();
    await guest.page.getByRole('button', { name: 'Nächstes Spiel' }).click();
    for (const p of both) await expect(p.getByText('Spiel 2 von 10')).toBeVisible();

    // „Karten neu laden“ geht auf beiden Seiten.
    for (const p of both) {
      await p.getByRole('button', { name: 'Karten neu laden' }).click();
      await expect(p.getByText('Karten sind aktuell')).toBeVisible({ timeout: 15_000 });
    }

    // Anna ist weg: Till lässt sie vertreten.
    await guest.page.close();
    await host.page.getByRole('button', { name: 'Durch Computer ersetzen?' }).click();
    await expect(host.page.getByText(/Anna ist nicht verbunden, ein Computer spielt solange/)).toBeVisible();

    expect(host.errors).toEqual([]);
    expect(guest.errors).toEqual([]);
  });
