import { type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

const openMenu = async (page: Page, item: string, group?: string) => {
  await page.getByLabel('Menü und Einstellungen').click();
  if (group) await page.getByRole('button', { name: group, exact: true }).click();
  await page.getByRole('button', { name: item, exact: true }).click();
};

test('Am Tisch auf Meister gestellt: Die nächste neue Runde beginnt wieder gegen Meister', async ({ page }) => {
  await freshStart(page);
  await openMenu(page, 'Einstellungen');
  const settings = page.getByRole('dialog', { name: 'Einstellungen' });
  await settings.getByRole('combobox', { name: /^Spielstärke/ }).first().selectOption({ label: 'Meister' });
  await page.keyboard.press('Escape');
  await expect(settings).toBeHidden();
  await page.reload();
  await openMenu(page, 'Neues Spiel');
  const setup = page.getByRole('dialog', { name: 'Neues Spiel' });
  await expect(setup.getByLabel('Spielstärke aller Computer')).toHaveValue('profi');
  await setup.getByRole('button', { name: 'Mischen und geben' }).click();
  await expect(page.getByRole('button', { name: /^Spielstärke von .*: Meister/ })).toHaveCount(3);
});

test('Online-Warteraum: Die zuletzt gespielte Stärke ist beim nächsten Tisch eingestellt', async ({ page }) => {
  await freshStart(page);
  const openTable = async () => {
    await openMenu(page, 'Online spielen', 'Mit anderen spielen');
    const dlg = page.getByRole('dialog', { name: /online spielen/i });
    await dlg.getByLabel('Dein Name').fill('Till');
    await dlg.getByRole('button', { name: /Über eigenen Server/ }).click();
    await dlg.getByLabel('Serveradresse').fill('http://127.0.0.1:8799');
    await dlg.getByRole('button', { name: /Der Server \(geheim\)/ }).click();
    await dlg.getByRole('button', { name: 'Tisch eröffnen' }).click();
  };
  const level = page.getByRole('combobox', { name: /^Computer/ }).first();
  await openTable();
  await expect(level).toHaveValue('mittel');
  await level.selectOption('profi');
  await page.getByRole('button', { name: 'Spiel starten' }).click();
  await expect(page.getByRole('button', { name: 'Spiel starten' })).toBeHidden();
  await page.goto('/');
  await openTable();
  await expect(level).toHaveValue('profi');
});

test('Neues Spiel: eine Stärke für alle Computer, auf Wunsch jeder einzeln', async ({ page }) => {
  await freshStart(page);
  await openMenu(page, 'Neues Spiel');
  const setup = page.getByRole('dialog', { name: 'Neues Spiel' });
  const all = setup.getByLabel('Spielstärke aller Computer');
  const one = (n: number) => setup.getByLabel(`Spielstärke Computer ${n}`);
  await expect(one(1)).toBeHidden();
  await all.selectOption({ label: 'Meister' });
  // Wer dazukommt, spielt so stark wie die anderen.
  await setup.getByLabel('Spieler am Tisch').selectOption('5');
  await expect(all).toHaveValue('profi');
  await setup.getByText('Einzeln einstellen').click();
  await expect(one(4)).toHaveValue('profi');
  await one(2).selectOption({ label: 'Einsteiger' });
  await expect(all.locator('option:checked')).toHaveText('gemischt');
  await one(2).selectOption({ label: 'Meister' });
  await expect(all).toHaveValue('profi');
  await expect(one(2)).toBeVisible();
  await setup.getByLabel('Spieler am Tisch').selectOption('4');
  await one(1).selectOption({ label: 'Einsteiger' });
  await setup.getByRole('button', { name: 'Mischen und geben' }).click();
  await expect(page.getByRole('button', { name: /^Spielstärke von .*: Meister/ })).toHaveCount(2);
  // Verschieden gewählt: beim nächsten Mal gleich aufgeklappt.
  await openMenu(page, 'Neues Spiel');
  await expect(one(1)).toHaveValue('leicht');
  await expect(one(1)).toBeVisible();
});
