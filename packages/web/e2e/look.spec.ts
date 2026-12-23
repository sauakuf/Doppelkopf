import { type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Aussehen je Spiel, Kartenrückseite und Töne; Abgleich der Einstellungen über das Spielerkonto. */
const serverUrl = 'http://127.0.0.1:8799';

const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
};
const openSettings = async (page: Page, group?: string) => {
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Einstellungen', exact: true }).click();
  const dlg = page.getByRole('dialog', { name: 'Einstellungen' });
  if (group) await dlg.locator('.acc-head', { hasText: group }).click();
  return dlg;
};
const close = async (page: Page) => {
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Einstellungen' })).toBeHidden();
};
const backs = (page: Page) => page.locator('.backs img').first();

test('Rückseite für alle und nur für ein Spiel, Ton je Ereignis', async ({ page }) => {
  await freshStart(page, {}, { 'skat.tutorial.v1': '1', 'doppelkopf.game.v1': 'doppelkopf' });
  const dlg = await openSettings(page, 'Aussehen');
  await dlg.getByRole('button', { name: 'Rauten rot' }).scrollIntoViewIfNeeded();
  await dlg.getByRole('button', { name: 'Rauten rot' }).click();
  await shot(page, 'rueckseiten');
  await dlg.getByRole('checkbox', { name: 'Nur für Doppelkopf' }).last().check();
  await dlg.getByRole('button', { name: 'Mondnacht' }).click();
  await dlg.locator('.acc-head', { hasText: 'Ansagen und Töne' }).click();
  // Zählt mit, ob wirklich Rauschen und Ton gestartet werden.
  await page.evaluate(() => {
    const w = window as unknown as { started: number };
    w.started = 0;
    for (const C of [AudioBufferSourceNode, OscillatorNode]) {
      const start = C.prototype.start;
      C.prototype.start = function (this: AudioScheduledSourceNode, ...a: []) {
        w.started++;
        return start.apply(this as never, a);
      };
    }
  });
  await dlg.getByRole('combobox', { name: 'Karte gelegt' }).selectOption('holz');
  expect(await page.evaluate(() => (window as unknown as { started: number }).started)).toBe(2);
  await dlg.getByRole('combobox', { name: 'Karte gelegt' }).scrollIntoViewIfNeeded();
  await shot(page, 'toene');
  await close(page);
  await expect(backs(page)).toHaveAttribute('src', /16213f/);
  await shot(page, 'tisch-mondnacht');
  // Der Wert für alle bleibt, wie er vor dem Häkchen war.
  const common = await page.evaluate(() => JSON.parse(localStorage.getItem('doppelkopf.prefs.v1')!));
  expect(common).toMatchObject({ cardBack: 'rauten-rot', sounds: { karte: 'holz' } });
});

test('Einstellungen kommen über das Spielerkonto auf das andere Gerät', async ({ browser }) => {
  test.setTimeout(60_000);
  const account = (await (await fetch(`${serverUrl}/liga/konto-neu`, { method: 'POST', body: JSON.stringify({ name: `S${test.info().project.name[0]}${Date.now() % 1e9}` }) })).json()) as { id: string; name: string; secret: string };
  const storage = {
    'doppelkopf.online.v1': JSON.stringify({ name: 'Till', way: 'server', serverUrl }),
    'doppelkopf.account.v1': JSON.stringify({ server: serverUrl, id: account.id, name: account.name, secret: account.secret }),
    'schafkopf.rules.v1': '1',
    'doppelkopf.game.v1': 'schafkopf',
  };
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = test.info().project.use;
  const device = async () => {
    const page = await (await browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch })).newPage();
    await freshStart(page, {}, storage, serverUrl);
    await page.getByRole('button', { name: 'Mischen und geben' }).click();
    return page;
  };
  const one = await device();
  await one.waitForFunction(() => localStorage.getItem('doppelkopf.sync.v1')?.includes('prefs.theme'));
  const dlg = await openSettings(one, 'Aussehen');
  await dlg.getByRole('button', { name: 'Filzgrün' }).click();
  await dlg.getByRole('group', { name: 'Blatt' }).getByRole('checkbox').check();
  await dlg.getByRole('group', { name: 'Blatt' }).getByRole('button', { name: 'Französisch' }).click();
  await shot(one, 'schafkopf-einstellungen');
  await dlg.locator('.acc-head', { hasText: 'Deine Geräte' }).click();
  await expect(dlg.getByText(`Gespeichert im Spielerkonto „${account.name}“`)).toBeVisible();
  await shot(one, 'geraete');
  await one.waitForFunction(() => localStorage.getItem('doppelkopf.sync.v1')?.includes('filz'));
  const two = await device();
  await two.waitForFunction(() => localStorage.getItem('doppelkopf.prefs.v1')?.includes('"filz"'));
  expect(await two.evaluate(() => JSON.parse(localStorage.getItem('doppelkopf.look.v1')!))).toEqual({ schafkopf: { deck: 'franzoesisch' } });
});
