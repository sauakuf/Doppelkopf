import { expect, test } from '@playwright/test';
import { freshStart } from './helpers';

const serverUrl = 'http://127.0.0.1:8799';

/** Fehler und Wunsch melden: Der Testserver nimmt sie an und zeigt sie unter /feedback. */
test('Fehler mit Spiel melden, danach einen Wunsch', async ({ page }) => {
  const shot = async (name: string) => {
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
  };
  const tag = Math.random().toString(36).slice(2, 10);
  await freshStart(page, {}, { 'doppelkopf.online.v1': JSON.stringify({ name: 'Anna', way: 'server', serverUrl }) }, serverUrl);
  const open = async () => {
    await page.getByLabel('Menü und Einstellungen').click();
    await shot('menue');
    await page.getByRole('button', { name: 'Hilfe und mehr' }).click();
    await page.getByRole('button', { name: 'Fehler oder Wunsch melden' }).click();
    return page.getByRole('dialog', { name: 'Fehler oder Wunsch melden' });
  };
  let dlg = await open();
  const send = dlg.getByRole('button', { name: 'Absenden' });
  await expect(send).toBeDisabled();
  await dlg.getByRole('textbox', { name: /Was ist passiert/ }).fill(`Der Stich blieb liegen ${tag}`);
  // Versehentlich geschlossen: Der Text ist noch da.
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  dlg = await open();
  await expect(dlg.getByRole('textbox', { name: /Was ist passiert/ })).toHaveValue(`Der Stich blieb liegen ${tag}`);
  await expect(dlg.getByLabel('Dein Name (freiwillig)')).toHaveValue('Anna');
  await expect(dlg.getByLabel(/Aktuelles Spiel mitschicken/)).toBeChecked();
  await shot('fehler');
  await send.click();
  await expect(page.getByText('Deine Fehlermeldung ist angekommen.')).toBeVisible();
  await shot('danke');
  await page.getByRole('button', { name: 'Fertig' }).click();

  dlg = await open();
  await dlg.getByRole('button', { name: /^Wunsch/ }).click();
  await expect(dlg.getByLabel(/Aktuelles Spiel mitschicken/)).toHaveCount(0);
  await dlg.getByRole('textbox', { name: /Was wünschst/ }).fill(`Ein Turniermodus ${tag}`);
  await send.click();
  await expect(page.getByText('Dein Wunsch ist angekommen.')).toBeVisible();

  const rows = ((await (await page.request.get(`${serverUrl}/feedback?format=json`)).json()) as { text: string; kind: string; name: string; place: string; game: string }[]).filter((r) => r.text.includes(tag));
  expect(rows.map((r) => [r.kind, r.name, r.place])).toEqual([['wunsch', 'Anna', 'Doppelkopf'], ['fehler', 'Anna', 'Doppelkopf']]);
  expect(rows[1]!.game).toMatch(/^DOKO1:/);
  await page.goto(`${serverUrl}/feedback`);
  await expect(page.getByText(`Der Stich blieb liegen ${tag}`)).toBeVisible();
  await shot('uebersicht');
});
