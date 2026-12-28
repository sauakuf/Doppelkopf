import { type Page, expect, test } from '@playwright/test';
import { fastBots, freshStart, playUntil } from './helpers';

test.describe('Doppelkopf', () => {
  test('Startseite: Tisch mit vier Spielern und 12 Karten auf der Hand', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await freshStart(page);
    await expect(page.getByRole('region', { name: 'Spieltisch' })).toBeVisible();
    await expect(page.getByText('Runde 1 von 16')).toBeVisible();
    await expect(page.locator('button.card')).toHaveCount(12);
    expect(errors).toEqual([]);
  });

  test('ein ganzes Spiel gegen drei Computer bis zur Abrechnung', async ({ page }) => {
    await freshStart(page);
    await fastBots(page);
    const result = page.getByRole('button', { name: 'Abrechnung zeigen' });
    await playUntil(page, () => result.isVisible());
    await result.click();
    await expect(page.getByText(/Weiter|Nächste Runde/).first()).toBeVisible();
    // Die Genauigkeit rechnet im Hintergrund und erscheint von selbst.
    await expect(page.locator('.accuracy summary').first()).toHaveText(/^Genauigkeit: \d+ % \(\d+ von \d+ Karten so gut wie der Meister\)$/, { timeout: 60_000 });
  });

  test('nach dem Rundenende doch weiterspielen', async ({ page }) => {
    await freshStart(page);
    await fastBots(page);
    await page.getByLabel('Menü und Einstellungen').click();
    await page.getByRole('button', { name: 'Ich möchte aufhören' }).click();
    await page.getByRole('button', { name: /Nach dieser Runde/ }).click();
    const toEnd = page.getByRole('button', { name: 'Zum Endstand' });
    await playUntil(page, () => toEnd.isVisible());
    await toEnd.click();
    const end = page.getByRole('dialog', { name: 'Endstand' });
    await expect(end).toBeVisible();
    // Genauigkeit über die Partie, eingeordnet zwischen den vier Computerstärken.
    await expect(end.getByRole('region', { name: 'Genauigkeit' }).locator('tbody tr')).toHaveCount(5, { timeout: 60_000 });
    await end.getByLabel('Weitere Runden').selectOption('2');
    await end.getByRole('button', { name: 'Doch weiterspielen' }).click();
    await expect(end).toBeHidden();
    await expect(page.locator('button.card')).toHaveCount(12);
    await expect(page.getByText(/Runde [12] von (8|12)/)).toBeVisible();
  });

  test('Spielstand bleibt nach dem Neuladen erhalten', async ({ page }) => {
    await freshStart(page);
    await playUntil(page, async () => (await page.locator('button.card').count()) <= 10);
    const before = await page.locator('button.card').count();
    await page.reload();
    await expect(page.locator('button.card')).toHaveCount(before);
  });

  test('Zahnrad-Menü: Einstellungen und Online-Dialog öffnen sich', async ({ page }) => {
    await freshStart(page);
    await page.getByLabel('Menü und Einstellungen').click();
    await page.getByRole('button', { name: 'Mit anderen spielen' }).click();
    await page.getByRole('button', { name: 'Online spielen' }).click();
    // Liegt gerade ein Vorbehalt an, ist das Vorbehalt-Feld ebenfalls ein Dialog.
    await expect(page.getByRole('dialog', { name: 'Online spielen' })).toBeVisible();
  });
});

test.describe('Zahnrad-Menü', () => {
  const openMenu = (page: Page) => page.getByLabel('Menü und Einstellungen').click();

  test('kurzes Menü: sechs Punkte, Verwandtes klappt auf', async ({ page }) => {
    await freshStart(page);
    await openMenu(page);
    const six = ['Neues Spiel', 'Mit anderen spielen', 'Üben', 'Mein Profil', 'Einstellungen', 'Hilfe und mehr'];
    const all = page.locator('.gear-pop button');
    await expect(all).toHaveText([...six, 'Ich möchte aufhören']);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/menue-${test.info().project.name}.png` });
    const groups = {
      'Mit anderen spielen': ['Online spielen', 'Stammtische', 'Turniere'],
      'Mein Profil': ['Profil ansehen', 'Erfolge', 'Statistik', 'Konto'],
      'Hilfe und mehr': ['Spiel teilen oder einfügen', 'Fehler oder Wunsch melden'],
      Üben: ['Lernen und üben', 'Übungsmodus', 'Blatt des Tages', 'Gespeicherte Blätter'],
    };
    for (const [name, items] of Object.entries(groups)) {
      await page.getByRole('button', { name, exact: true }).click();
      // Nur eine Gruppe ist offen.
      await expect(all).toHaveCount(7 + items.length);
      await expect(page.getByRole('group', { name, exact: true }).getByRole('button')).toHaveText(items);
    }
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/menue-offen-${test.info().project.name}.png` });
    // Beim nächsten Öffnen sind die Gruppen wieder zu.
    await openMenu(page);
    await openMenu(page);
    await expect(all).toHaveCount(7);
    await page.getByRole('button', { name: 'Üben', exact: true }).click();
    await page.getByRole('button', { name: 'Lernen und üben' }).click();
    const learn = page.getByRole('dialog', { name: 'Lernen und üben' });
    await expect(learn.getByRole('button', { name: /Tutorial/ })).toBeVisible();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/lernen-${test.info().project.name}.png` });
    await learn.getByRole('button', { name: /Übungsaufgaben/ }).click();
    await expect(page.getByRole('heading', { name: 'Übungsaufgaben' })).toBeVisible();
  });

  test('Sonderspiele einzeln: alle Seiten beginnen oben, dann Aufgaben, dann zurück zum Spiel', async ({ page }) => {
    await freshStart(page);
    await openMenu(page);
    await page.getByRole('button', { name: 'Üben', exact: true }).click();
    await page.getByRole('button', { name: 'Lernen und üben' }).click();
    await page.getByRole('dialog', { name: 'Lernen und üben' }).getByRole('button', { name: /^Sonderspiele/ }).click();
    for (const title of ['Gesund oder Vorbehalt?', 'Hochzeit', 'Armut', 'Solo', 'Welche Soli', 'Schweine', 'Superschwein']) {
      await expect(page.locator('.lesson h2')).toContainText(title);
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
      await page.getByRole('button', { name: 'Weiter', exact: true }).click();
    }
    await expect(page.getByRole('heading', { name: 'Aufgabe 1/8' })).toBeVisible();
    await page.getByRole('button', { name: 'Hochzeit', exact: true }).click();
    await expect(page.locator('.puzzle-verdict')).toContainText('Richtig!');
    await page.getByRole('button', { name: 'Nächste Aufgabe' }).click();
    await page.getByRole('button', { name: 'Überspringen' }).click();
    await expect(page.locator('.lesson')).toHaveCount(0);
  });

  test('Spiel teilen und den Code gleich wieder einfügen', async ({ page }) => {
    // Ohne Teilen-Menü und Zwischenablage steht der Text zum Kopieren da.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'share', { value: undefined });
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('gesperrt')) } });
    });
    await freshStart(page);
    await openMenu(page);
    await page.getByRole('button', { name: 'Hilfe und mehr' }).click();
    await page.getByRole('button', { name: 'Spiel teilen oder einfügen' }).click();
    const dlg = page.getByRole('dialog', { name: 'Spiel teilen oder einfügen' });
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/teilen-${test.info().project.name}.png` });
    await dlg.getByRole('button', { name: 'Dieses Spiel teilen' }).click();
    const copy = page.getByRole('dialog', { name: 'Spiel teilen', exact: true });
    const text = await copy.locator('textarea').inputValue();
    expect(text).toContain('DOKO1:');
    await copy.getByRole('button', { name: 'Fertig' }).click();
    await dlg.getByLabel('Spielcode').fill(text);
    await dlg.getByRole('button', { name: 'Von vorn, gleiche Karten' }).click();
    await expect(dlg).toBeHidden();
    await expect(page.locator('button.card')).toHaveCount(12);
  });

  test('„Als App installieren“ steht in den Einstellungen', async ({ page }) => {
    await freshStart(page);
    await page.evaluate(() => {
      const e = Object.assign(new Event('beforeinstallprompt'), { prompt: async () => {}, userChoice: Promise.resolve({ outcome: 'accepted' }) });
      window.dispatchEvent(e);
    });
    await openMenu(page);
    await page.getByRole('button', { name: 'Einstellungen', exact: true }).click();
    const dlg = page.getByRole('dialog', { name: 'Einstellungen' });
    await dlg.getByLabel('Einstellung suchen').fill('instalieren');
    const install = dlg.getByRole('button', { name: 'Installieren', exact: true });
    await expect(install).toBeVisible();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/install-${test.info().project.name}.png` });
    await install.click();
    await expect(install).toHaveCount(0);
  });
});

test.describe('Einstellungen durchsuchen', () => {
  test('bei einem Tippfehler erscheint die ähnlichste Einstellung', async ({ page }) => {
    await freshStart(page);
    await page.getByLabel('Menü und Einstellungen').click();
    await page.getByRole('button', { name: 'Einstellungen', exact: true }).click();
    const dlg = page.getByRole('dialog', { name: 'Einstellungen' });
    const field = dlg.getByLabel('Einstellung suchen');
    await field.fill('Vibriren');
    await expect(dlg.getByRole('status')).toContainText('Das ist am ähnlichsten');
    await expect(dlg.getByRole('checkbox', { name: /Vibrieren, wenn du am Zug bist/ })).toBeVisible();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/suche-${test.info().project.name}.png` });
    await field.fill('Vibrieren');
    await expect(dlg.getByText('Das ist am ähnlichsten')).toHaveCount(0);
    await field.fill('xyzzy');
    await expect(dlg.getByRole('status')).toContainText('Nichts gefunden');
  });
});
