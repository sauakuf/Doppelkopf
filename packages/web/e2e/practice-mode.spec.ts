import { type Page, expect, test } from '@playwright/test';
import { fastBots, freshStart, playUntil } from './helpers';

const shot = async (page: Page, name: string, project: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}-${project}.png` });
};
const open = async (page: Page) => {
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Üben', exact: true }).click();
  await page.getByRole('button', { name: 'Übungsmodus' }).click();
  return page.getByRole('dialog', { name: 'Übungsmodus' });
};
const cards = (page: Page) => page.locator('.me button.card').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')!.split(' (')[0]!.split(',')[0]!).sort());

test('Übungsmodus: eigene Armut, dann dieselben Karten nochmal, andere Reihenfolge und Platz tauschen', async ({ page }, info) => {
  await freshStart(page);
  const pick = await open(page);
  await pick.getByRole('button', { name: /^Solo/ }).click();
  await pick.getByLabel('Gewinnchance', { exact: true }).selectOption('bereich');
  await shot(page, 'auswahl', info.project.name);
  await pick.getByRole('button', { name: /^Eigene Armut/ }).click();
  await pick.getByRole('button', { name: 'Karten geben' }).click();
  await expect(page.getByText('Übung: Eigene Armut')).toBeVisible({ timeout: 20_000 });
  await fastBots(page);
  const armut = page.getByRole('button', { name: /^Armut/ });
  await expect(armut).toBeVisible();
  const hand = await cards(page);
  expect(hand).toHaveLength(12);
  await armut.click();
  const more = page.getByRole('button', { name: 'Weiter üben' });
  await playUntil(page, () => more.isVisible());
  // Jemand hat sie mitgenommen: Es gibt ein richtiges Spiel.
  await expect(page.getByRole('dialog', { name: /gewinnt/ })).toBeVisible();
  await more.click();
  const after = page.getByRole('dialog', { name: 'Weiter üben' });
  await shot(page, 'danach', info.project.name);

  await after.getByRole('button', { name: 'Nochmal spielen' }).click();
  await expect(page.getByText('Übung: gleiche Karten nochmal')).toBeVisible();
  await expect(armut).toBeVisible();
  expect(await cards(page)).toEqual(hand);

  await playUntil(page, () => more.isVisible());
  await more.click();
  await after.getByLabel('Tauschen mit').selectOption('1');
  await after.getByRole('button', { name: 'Tauschen', exact: true }).click();
  await expect(page.getByText('Übung: gleiche Karten, Platz getauscht')).toBeVisible();
  await expect(page.locator('.me button.card').first()).toBeVisible();
  expect(await cards(page)).not.toEqual(hand);

  // Mitten im Spiel zurück an den eigenen Tisch.
  await page.getByRole('button', { name: 'Zurück zum Tisch' }).click();
  await expect(page.getByText(/^Runde 1 von/)).toBeVisible();
});

test('Übungsmodus: Solo mit Gewinnchance; gespeichertes Blatt fehlt noch', async ({ page }, info) => {
  await freshStart(page);
  const pick = await open(page);
  await pick.getByRole('button', { name: /^Gespeichertes Blatt/ }).click();
  await pick.getByRole('button', { name: 'Karten geben' }).click();
  await expect(pick.getByRole('alert')).toContainText('Noch kein Blatt gespeichert');
  await pick.getByRole('button', { name: /^Solo/ }).click();
  await pick.getByLabel('Gewinnchance', { exact: true }).selectOption('mindestens');
  await pick.getByLabel('Mindeste Gewinnchance').selectOption('60');
  await pick.getByRole('button', { name: 'Karten geben' }).click();
  await expect(page.getByText('Übung: Solo')).toBeVisible({ timeout: 40_000 });
  await fastBots(page);
  await shot(page, 'solo', info.project.name);
  const more = page.getByRole('button', { name: 'Weiter üben' });
  await playUntil(page, () => more.isVisible());
  await more.click();
  const after = page.getByRole('dialog', { name: 'Weiter üben' });
  await expect(after.getByText(/in etwa \d+ von 100 Spielen/)).toBeVisible();
  await shot(page, 'danach-solo', info.project.name);
  await after.getByRole('button', { name: 'So spielen' }).click();
  await expect(page.getByText('Übung: gleiche Karten, andere Reihenfolge')).toBeVisible();
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Andere Übung wählen' }).click();
  await expect(pick).toBeVisible();
});

test('Übungsmodus: Armut vom rechten Nachbarn angeboten', async ({ page }, info) => {
  await freshStart(page);
  const pick = await open(page);
  await pick.getByRole('button', { name: /^Armut angeboten/ }).click();
  await pick.getByLabel('Wer hat die Armut?').selectOption('3');
  await pick.getByRole('button', { name: 'Karten geben' }).click();
  await expect(page.getByText('Übung: Armut angeboten')).toBeVisible({ timeout: 20_000 });
  await fastBots(page);
  const ask = page.getByRole('dialog', { name: 'Armut mitnehmen?' });
  // Nicht mit `playUntil`: Das lehnt ab, wenn der Dialog genau zwischen zwei Prüfungen aufgeht.
  await page.getByRole('button', { name: 'Gesund', exact: true }).click();
  await expect(ask).toBeVisible({ timeout: 30_000 });
  await shot(page, 'angebot', info.project.name);
  // Ablehnen: Ein anderer nimmt sie mit, oder es wird neu gegeben. Danach geht es in jedem Fall weiter.
  const more = page.getByRole('button', { name: 'Weiter üben' });
  await playUntil(page, () => more.isVisible());
  await more.click();
  await expect(page.getByRole('dialog', { name: 'Weiter üben' })).toBeVisible();
});
