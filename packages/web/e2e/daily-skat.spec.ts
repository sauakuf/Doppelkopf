import { expect, test } from '@playwright/test';
import { createAccount, freshStart, playSkat } from './helpers';

// Zugang wie in den Apps (anderer Ursprung als der Server, deshalb Prüfwert statt Cookie).
const SERVER = 'http://127.0.0.1:8799';

test('Blatt des Tages für Skat: spielen, neu laden, Ergebnis mit anderen vergleichen', async ({ page }, info) => {
  await freshStart(
    page,
    {},
    {
      'doppelkopf.beta.v1': JSON.stringify({ server: SERVER, key: 'test', hashed: true }),
      'doppelkopf.game.v1': 'skat',
      'skat.tutorial.v1': '1',
      'skat.prefs.v1': JSON.stringify({ deck: 'franzoesisch', tempo: 'schnell', tips: true, bidAdvice: true }),
    },
  );
  await page.getByRole('button', { name: 'Mischen und geben' }).click();
  const open = async () => {
    await page.getByLabel('Menü und Einstellungen').click();
    await page.getByRole('button', { name: 'Üben', exact: true }).click();
    await page.getByRole('button', { name: 'Blatt des Tages' }).click();
  };
  await open();
  const dialog = page.getByRole('dialog', { name: 'Blatt des Tages' });
  await expect(dialog.getByText(/Seeger-Fabian/)).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/skat-intro-${info.project.name}.png` });
  await dialog.getByRole('button', { name: 'Karten aufnehmen' }).click();
  await expect(page.getByText(/Blatt des Tages, \d+\. /)).toBeVisible();
  const cards = page.locator('.skat-hand button.card');
  await expect(cards).toHaveCount(10);

  const compare = page.getByRole('button', { name: 'Ergebnisse vergleichen' });

  // Nach dem Neuladen geht dasselbe Spiel weiter, ohne neuen Versuch, Tipps und Wahl der Stärke.
  await playSkat(page, async () => (await cards.count()) <= 8 || (await compare.isVisible()));
  await expect(page.getByRole('button', { name: '💡 Tipp' })).toHaveCount(0);
  await expect(page.locator('.bid-advice, .lvl-btn')).toHaveCount(0);
  const left = await cards.count();
  await page.reload();
  await open();
  await expect(cards).toHaveCount(left);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/skat-spiel-${info.project.name}.png` });
  await playSkat(page, () => compare.isVisible());
  await compare.click();

  // Ohne Konto sieht man das eigene Ergebnis; mit Konto steht man in der Liste.
  await expect(dialog.getByText(/für dich/)).toBeVisible();
  const name = `S${info.project.name}${Date.now() % 1e6}`;
  await dialog.getByLabel('Name für das Konto').fill(name);
  await createAccount(page);
  await expect(dialog.locator('tr.mine')).toContainText(name);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/skat-liste-${info.project.name}.png` });

  // Zurück an der Liste; beim nächsten Öffnen kommt gleich die Tagesliste.
  await dialog.getByRole('button', { name: 'Zurück zum Tisch' }).click();
  await expect(page.getByText('Spiel 1 von 12')).toBeVisible();
  await open();
  await expect(dialog.locator('tr.mine')).toContainText(name);
  await dialog.getByRole('button', { name: 'Spiel ansehen' }).click();
  await expect(compare).toBeVisible();
});
