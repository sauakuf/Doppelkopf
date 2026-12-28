import { type Browser, type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

const serverUrl = 'http://127.0.0.1:8799';

const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
};

type Acc = { id: string; name: string; secret: string };

test('Anmeldecode verloren: Der Stammtisch gibt einen neuen frei, angemeldete Geräte werden gewarnt', async ({ browser, request }) => {
  const id = `${test.info().project.name.slice(0, 1)}${Date.now().toString(36).slice(-5)}`;
  const liga = async <T>(op: string, data: Record<string, unknown>) => (await (await request.post(`${serverUrl}/liga/${op}`, { data })).json()) as T;
  const open = async (b: Browser, a?: Acc) => {
    const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = test.info().project.use;
    const page = await (await b.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch })).newPage();
    await freshStart(page, {}, a ? { 'doppelkopf.account.v1': JSON.stringify({ server: serverUrl, ...a }) } : {}, serverUrl);
    return page;
  };
  const tables = async (p: Page) => {
    await p.getByLabel('Menü und Einstellungen').click();
    await p.getByRole('button', { name: 'Mit anderen spielen' }).click();
    await p.getByRole('button', { name: 'Stammtische' }).click();
    return p.getByRole('dialog', { name: 'Stammtische' });
  };

  const [till, anna, bert] = [await liga<Acc>('konto-neu', { name: `Till ${id}` }), await liga<Acc>('konto-neu', { name: `Anna ${id}` }), await liga<Acc>('konto-neu', { name: `Bert ${id}` })];
  const { code, id: group } = await liga<{ code: string; id: string }>('gruppe-neu', { secret: till.secret, name: 'Donnerstagsrunde' });
  for (const a of [anna, bert]) await liga('gruppe-beitreten', { secret: a.secret, code });
  const later = (days: number) => request.get(`${serverUrl}/test-tage?code=${code}&tage=${days}`);
  await later(8);

  // Neues Gerät ohne Code: anfragen.
  const lost = await open(browser);
  let dlg = await tables(lost);
  await dlg.getByRole('button', { name: 'Anmeldecode verloren?' }).click();
  await dlg.getByLabel('Name deines Kontos').fill(till.name);
  await dlg.getByLabel('Code deines Stammtischs').fill(code);
  await dlg.getByRole('form', { name: 'Neuen Anmeldecode anfragen' }).scrollIntoViewIfNeeded();
  await shot(lost, 'anfragen');
  await dlg.getByRole('button', { name: 'Neuen Code anfragen' }).click();
  const box = dlg.getByRole('group', { name: 'Neuer Anmeldecode' });
  await expect(box).toContainText('0 von 2');
  await box.scrollIntoViewIfNeeded();
  await shot(lost, 'kennzahl');
  const number = (await box.locator('.account-code').textContent())!;

  // Altes Gerät, noch angemeldet: Es warnt.
  const old = await open(browser, till);
  await expect(old.getByRole('alert')).toContainText('neuen Anmeldecode für dein Konto');
  await shot(old, 'warnung');
  await old.getByRole('button', { name: 'Später' }).click();
  await expect(old.getByRole('alert')).toHaveCount(0);

  // Anna stimmt in der Mitgliederliste zu, Bert auch.
  const page = await open(browser, anna);
  dlg = await tables(page);
  await dlg.getByRole('button', { name: 'Mitglieder (Abstimmung läuft)' }).click();
  const ask = dlg.getByRole('group', { name: `Neuer Anmeldecode für Till ${id}` });
  await ask.getByLabel(/^Kennzahl/).fill(number === '1234' ? '4321' : '1234');
  await ask.getByRole('button', { name: 'Zustimmen' }).click();
  await expect(dlg.getByRole('alert')).toContainText('Diese Kennzahl stimmt nicht');
  await ask.getByLabel(/^Kennzahl/).fill(number);
  await ask.scrollIntoViewIfNeeded();
  await shot(page, 'zustimmen');
  await ask.getByRole('button', { name: 'Zustimmen' }).click();
  await expect(ask).toContainText('1 von 2');
  await expect(ask.getByRole('button', { name: 'Stimme zurücknehmen' })).toBeVisible();
  await liga('mitglied-code', { secret: bert.secret, group, member: till.id, number });

  // Nach drei Tagen, auch nach dem Neuladen: abholen.
  await later(3);
  await lost.reload();
  dlg = await tables(lost);
  await dlg.getByRole('button', { name: 'Neuen Code holen' }).click();
  const secret = (await dlg.locator('.account-code').textContent())!;
  await shot(lost, 'neuer-code');
  await dlg.getByLabel('Ich habe den Code gesichert').check();
  await dlg.getByRole('button', { name: 'Weiter' }).click();
  await expect(dlg.getByText('Donnerstagsrunde')).toBeVisible();
  expect(await liga('konto', { secret })).toMatchObject({ id: till.id });
  expect(await liga('konto', { secret: till.secret })).toHaveProperty('error');
});
