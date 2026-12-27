import { type Page, expect, test } from '@playwright/test';
import { createAccount, freshStart } from './helpers';

// Zugang wie in den Apps (anderer Ursprung als der Server, deshalb Prüfwert statt Cookie).
const SERVER = 'http://127.0.0.1:8799';

/** Als Mensch weiterspielen: „Weiter“, die kleinste erlaubte Ansage oder die erste erlaubte Karte, bis das Ergebnis da ist. */
async function playOut(page: Page) {
  const done = page.getByRole('button', { name: 'Ergebnisse vergleichen' });
  const moves = [page.locator('.bid-panel').getByRole('button', { name: 'Weiter', exact: true }), page.locator('.st-bids button:enabled').first(), page.locator('.skat-hand button.card.playable').first()];
  for (let i = 0; i < 1500 && !(await done.isVisible()); i++) {
    let moved = false;
    for (const b of moves) if (!moved && (await b.isVisible())) moved = await b.dispatchEvent('click', undefined, { timeout: 2000 }).then(() => true, () => false);
    if (!moved) await page.waitForTimeout(50);
  }
  await done.click();
}

test('Blätter des Tages verbunden: nach Doppelkopf und Skat weiter mit Schafkopf und Stiche ansagen', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name: string) => {
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${info.project.name}-${name}.png` });
  };
  const day = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
  await freshStart(
    page,
    {},
    {
      'doppelkopf.beta.v1': JSON.stringify({ server: SERVER, key: 'test', hashed: true }),
      'skat.prefs.v1': JSON.stringify({ deck: 'franzoesisch', tempo: 'schnell' }),
      'doppelkopf.daily.results.v1': JSON.stringify([{ day, points: 4, eyes: 151, party: 're', kind: 'Normalspiel' }]),
      'skat.daily.results.v1': JSON.stringify([{ day, points: 40, role: 'gegen', kind: 'grand', hand: false, ouvert: false, won: true, eyes: 63 }]),
    },
  );
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Üben', exact: true }).click();
  await page.getByRole('button', { name: 'Blatt des Tages' }).click();
  const dialog = page.getByRole('dialog', { name: 'Blatt des Tages' });
  await expect(dialog.getByRole('button', { name: /^Skat/ })).toContainText('✓ +40');
  await shot('doppelkopf-liste');

  // Skat ist schon gespielt, also kommt Schafkopf; die Regeln lassen sich vorher ansehen.
  await dialog.getByRole('button', { name: 'Weiter mit Schafkopf' }).click();
  await expect(page.getByRole('heading', { name: 'Schafkopf', level: 1 })).toBeVisible();
  await shot('schafkopf-intro');
  await dialog.getByRole('button', { name: 'Regeln lernen' }).click();
  await page.keyboard.press('Escape');
  await dialog.getByRole('button', { name: 'Karten aufnehmen' }).click();
  await expect(page.getByText(/Blatt des Tages, \d+\. /)).toBeVisible();
  await expect(page.locator('.skat-hand button.card')).toHaveCount(8);
  await expect(page.locator('.tipbar, .lvl-btn')).toHaveCount(0);
  await shot('schafkopf-spiel');
  await playOut(page);
  await expect(dialog.getByText(/für dich/)).toBeVisible();
  const name = `V${info.project.name}${Date.now() % 1e6}`;
  await dialog.getByLabel('Name für das Konto').fill(name);
  await createAccount(page);
  await expect(dialog.locator('tr.mine')).toContainText(name);
  await shot('schafkopf-liste');

  await dialog.getByRole('button', { name: 'Weiter mit Stiche ansagen' }).click();
  await dialog.getByRole('button', { name: 'Karten aufnehmen' }).click();
  await expect(page.locator('.skat-hand button.card')).toHaveCount(10);
  await shot('stiche-spiel');
  await playOut(page);
  await expect(dialog.locator('tr.mine')).toContainText(name);
  await expect(dialog.getByText('Du hast heute alle 4 Blätter gespielt.')).toBeVisible();
  await shot('stiche-liste');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  // Zurück geht es an den Tisch, von dem man kam.
  await dialog.getByRole('button', { name: 'Zurück zum Tisch' }).click();
  await expect(page.getByText('Runde 1 von 16')).toBeVisible();
  expect(errors).toEqual([]);
});
