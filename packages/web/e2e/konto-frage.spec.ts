import { type Browser, type Page, expect, test } from '@playwright/test';
import { createAccount, freshStart } from './helpers';

const serverUrl = 'http://127.0.0.1:8799';

const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
};

async function guestAt(browser: Browser, code: string, name: string) {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL } = test.info().project.use;
  const page = await (await browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL })).newPage();
  await freshStart(page, {}, { 'skat.prefs.v1': JSON.stringify({ tempo: 'schnell' }), 'doppelkopf.kontofrage.v1': 'null' }, serverUrl);
  await page.goto(`${serverUrl}/?tisch=${code}`);
  await page.getByLabel('Dein Name').fill(name);
  await page.getByRole('button', { name: 'An den Tisch' }).click();
  return page;
}

test('Gast am Stammtisch: Konto wird vorgeschlagen, angelegt und macht gleich zum Mitglied', async ({ browser, request }) => {
  const id = `${test.info().project.name.slice(0, 1)}${Date.now().toString(36).slice(-5)}`;
  const liga = async <T>(op: string, body: Record<string, unknown>) => (await (await request.post(`${serverUrl}/liga/${op}`, { data: body })).json()) as T;
  const { secret } = await liga<{ secret: string }>('konto-neu', { name: `Till ${id}` });
  const { code } = await liga<{ code: string }>('gruppe-neu', { secret, name: 'Kontorunde' });

  const anna = await guestAt(browser, code, `Anna ${id}`);
  const ask = anna.getByRole('dialog', { name: 'Möchtest du ein Spielerkonto?' });
  await expect(ask).toContainText('Kontorunde');
  expect(await ask.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);
  await shot(anna, 'frage');

  // Ein zweiter Gast möchte nicht mehr gefragt werden, auch nicht nach dem Neuladen.
  const bert = await guestAt(browser, code, `Bert ${id}`);
  await bert.getByRole('button', { name: 'Nicht mehr fragen' }).click();
  await bert.reload();
  const bertRoom = bert.getByRole('dialog', { name: 'Kontorunde' });
  await expect(bertRoom.getByText('Du bist als Gast hier.')).toBeVisible();
  await expect(bertRoom.getByRole('button', { name: 'Konto anlegen' })).toBeVisible();
  await expect(bert.getByRole('dialog', { name: 'Möchtest du ein Spielerkonto?' })).toHaveCount(0);

  await ask.getByRole('button', { name: 'Konto anlegen' }).click();
  const setup = anna.getByRole('dialog', { name: 'Spielerkonto' });
  await expect(setup.getByLabel('Name für das Konto')).toHaveValue(`Anna ${id}`);
  await setup.getByRole('button', { name: 'Konto anlegen' }).click();
  const page = setup.getByRole('group', { name: 'Sichere deinen Anmeldecode' });
  await expect(page.getByRole('button', { name: 'Weiter' })).toBeDisabled();
  await shot(anna, 'code');
  // Bert startet währenddessen: Annas Anmeldung bleibt offen.
  await bertRoom.getByRole('button', { name: 'Spiel starten' }).click();
  await expect(bert.locator('.online-chip')).toContainText(code);
  await page.getByLabel('Ich habe den Code gesichert').check();
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(setup.getByLabel('Einladungscode')).toHaveCount(0);
  await setup.getByRole('button', { name: 'Einrichtung abschließen' }).click();
  await expect(setup).toHaveCount(0);
  await expect(anna.locator('.online-chip')).toContainText(code);
  await expect.poll(async () => (await liga<{ tables: { members: string[] }[] }>('stammtische', { secret })).tables[0]!.members).toContain(`Anna ${id}`);
});

test('Im Warteraum: Nach dem Anlegen sitzt man als Mitglied auf seinem Platz', async ({ browser, request }) => {
  const id = `${test.info().project.name.slice(0, 1)}${Date.now().toString(36).slice(-5)}`;
  const liga = async <T>(op: string, body: Record<string, unknown>) => (await (await request.post(`${serverUrl}/liga/${op}`, { data: body })).json()) as T;
  const { secret } = await liga<{ secret: string }>('konto-neu', { name: `Theo ${id}` });
  const { code } = await liga<{ code: string }>('gruppe-neu', { secret, name: 'Warterunde' });
  const page = await guestAt(browser, code, `Carla ${id}`);
  await page.getByRole('button', { name: 'In einem Monat fragen' }).click();
  const room = page.getByRole('dialog', { name: 'Warterunde' });
  await room.getByRole('button', { name: 'Konto anlegen' }).click();
  await createAccount(page);
  await expect(room.getByRole('button', { name: 'Bestenliste' })).toBeVisible();
  await expect(room.locator('.lobby li')).toHaveText([`Carla ${id} (du)`]);
  await shot(page, 'mitglied');
});

test('Ohne Stammtisch: gefragt wird erst nach der fertigen Partie beim Verlassen des Tisches', async ({ browser, page }) => {
  const server = JSON.stringify({ name: 'Gerd', way: 'server', serverUrl, secret: true });
  await freshStart(page, {}, { 'skat.prefs.v1': JSON.stringify({ tempo: 'schnell' }), 'doppelkopf.game.v1': 'schwimmen', 'doppelkopf.online.v1': server, 'doppelkopf.kontofrage.v1': 'null', 'schwimmen.rules.v1': '1' }, serverUrl);
  const ask = page.getByRole('dialog', { name: 'Möchtest du ein Spielerkonto?' });
  await page.getByRole('dialog', { name: 'Neue Partie Schwimmen' }).getByRole('button', { name: 'Austeilen' }).click();
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Mit anderen spielen' }).click();
  await page.getByRole('button', { name: 'Online spielen' }).click();
  await page.getByRole('button', { name: 'Tisch eröffnen' }).click();
  const mate = await guestAt(browser, (await page.locator('.room-code').textContent())!.trim(), 'Uwe');
  await page.getByRole('combobox', { name: 'Spieler am Tisch' }).selectOption('2');
  await page.getByRole('combobox', { name: /^Leben/ }).selectOption('1');
  await page.getByRole('button', { name: 'Spiel starten' }).click();
  const done = page.getByRole('button', { name: 'Fertig', exact: true });
  for (let i = 0; i < 800 && !(await done.isVisible()); i++) {
    for (const p of [page, mate]) {
      for (const name of ['Behalten', 'Klopfen', 'Schieben', 'Nächstes Spiel']) {
        const b = p.getByRole('button', { name, exact: true, disabled: false });
        if (await b.isVisible()) {
          await b.click({ timeout: 2000 }).catch(() => undefined);
          break;
        }
      }
    }
    await page.waitForTimeout(40);
  }
  await expect(ask).toHaveCount(0);
  await done.click();
  await expect(ask).toBeVisible();
  await shot(page, 'nach-partie');
  await ask.getByRole('button', { name: 'In einem Monat fragen' }).click();
  await expect(ask).toHaveCount(0);
});

test('Mein Profil → Konto: Anmeldecode zeigen, abmelden und mit dem Code wieder anmelden', async ({ page, request }) => {
  const id = `${test.info().project.name.slice(0, 1)}${Date.now().toString(36).slice(-5)}`;
  const a = (await (await request.post(`${serverUrl}/liga/konto-neu`, { data: { name: `Dora ${id}` } })).json()) as { secret: string };
  await freshStart(page, {}, { 'doppelkopf.account.v1': JSON.stringify({ ...a, server: serverUrl }) }, serverUrl);
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Mein Profil' }).click();
  await page.getByRole('button', { name: 'Konto', exact: true }).click();
  const dlg = page.getByRole('dialog', { name: 'Konto' });
  await expect(dlg).toContainText(`Angemeldet als Dora ${id}`);
  await expect(dlg.locator('.account-code')).toHaveCount(0);
  await dlg.getByRole('button', { name: 'Anmeldecode zeigen' }).click();
  await expect(dlg.locator('.account-code')).toHaveText(a.secret);
  expect(await dlg.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);
  await shot(page, 'konto');
  await dlg.getByRole('button', { name: /^Auf diesem Gerät abmelden/ }).click();
  await dlg.getByRole('button', { name: 'Abmelden', exact: true }).click();
  await dlg.getByLabel('Anmeldecode', { exact: true }).fill(a.secret);
  await dlg.getByRole('button', { name: 'Anmelden', exact: true }).click();
  await expect(dlg).toContainText(`Angemeldet als Dora ${id}`);
});
