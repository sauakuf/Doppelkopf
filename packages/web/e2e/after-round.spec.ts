import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { fastBots, freshStart, playUntil } from './helpers';

/** Spielstand am Rundenende. */
const TABLE = readFileSync(new URL('./fixtures/evening.json', import.meta.url), 'utf8');

test('Rundenende: Einstellungen, Blatt des Tages, andere Spielarten und Spiel wechseln', async ({ page }) => {
  await freshStart(page, {}, { 'doppelkopf.table.v1': TABLE });
  const end = page.getByRole('dialog', { name: 'Endstand' });
  const other = end.getByRole('region', { name: 'Etwas anderes spielen' });
  const dialog = (name: string) => page.getByRole('dialog', { name, exact: true });

  // Jeder Dialog liegt über dem Rundenende und führt dorthin zurück.
  await other.getByRole('button', { name: 'Einstellungen' }).click();
  await dialog('Einstellungen').getByRole('combobox', { name: /^Tempo/ }).selectOption('schnell');
  await page.keyboard.press('Escape');
  await expect(dialog('Einstellungen')).toBeHidden();
  for (const name of ['Online spielen', 'Lernen und üben']) {
    await other.getByRole('button', { name }).click();
    await expect(dialog(name)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(name)).toBeHidden();
  }
  await expect(end).toBeVisible();

  await other.getByRole('button', { name: 'Blatt des Tages' }).click();
  await expect(dialog('Blatt des Tages')).toBeVisible();
  await expect(end).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(end).toBeVisible();

  await other.getByRole('button', { name: 'Spiel wechseln' }).click();
  await dialog('Spiel wählen').getByRole('button', { name: /^Schafkopf/ }).click();
  await expect(page.getByRole('heading', { name: 'Schafkopf', level: 1 })).toBeVisible();
  await expect(end).toBeHidden();
});

test('Abrechnung mitten in der Runde: Blatt des Tages ansehen und zur selben Abrechnung zurück', async ({ page }) => {
  await freshStart(page);
  await fastBots(page);
  const next = page.getByRole('button', { name: 'Nächste Runde' });
  await playUntil(page, () => next.isVisible());
  const daily = page.getByRole('button', { name: 'Blatt des Tages' });
  await expect(daily).toBeHidden();
  const other = page.getByRole('button', { name: 'Etwas anderes spielen' });
  const choice = page.getByRole('dialog', { name: 'Etwas anderes spielen' });
  const size = page.viewportSize()!;
  if (size.width >= 1100) {
    // Am Computer ohne Scrollen erreichbar, in derselben Zeile wie „Nächste Runde“.
    await expect(other).toBeInViewport({ ratio: 1 });
    const [a, b] = [(await other.boundingBox())!, (await next.boundingBox())!];
    expect(Math.abs(a.y - b.y)).toBeLessThan(5);
    expect(a.x).toBeLessThan(b.x);
  }
  // Einstellungen liegen über der Abrechnung und führen dorthin zurück; „Zurück“ schließt nur die Auswahl.
  await other.click();
  await choice.getByRole('button', { name: 'Einstellungen' }).click();
  await expect(choice).toBeHidden();
  await expect(page.getByRole('dialog', { name: 'Einstellungen' })).toBeVisible();
  await page.keyboard.press('Escape');
  await other.click();
  await choice.getByRole('button', { name: 'Zurück' }).click();
  await expect(choice).toBeHidden();
  await other.click();
  await daily.click();
  await expect(page.getByRole('dialog', { name: 'Blatt des Tages' })).toBeVisible();
  await expect(next).toBeHidden();
  await page.keyboard.press('Escape');
  await next.click();
  await expect(page.getByText(/Runde 2 von/)).toBeVisible();
});

test('Escape schließt einen Dialog auch, wenn es im Augenblick des Öffnens kommt', async ({ page }) => {
  await freshStart(page, {}, { 'doppelkopf.table.v1': TABLE });
  // „Online spielen“ wird nachgeladen und deshalb erst nach dem Klick eingebaut.
  await page.evaluate(() => {
    new MutationObserver((_, o) => {
      if (!document.querySelector('[role=dialog][aria-label="Online spielen"]')) return;
      o.disconnect();
      document.body.dataset.escape = 'gedrückt';
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    }).observe(document.body, { childList: true, subtree: true });
  });
  await page.getByRole('region', { name: 'Etwas anderes spielen' }).getByRole('button', { name: 'Online spielen' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-escape', 'gedrückt');
  await expect(page.getByRole('dialog', { name: 'Online spielen', exact: true })).toBeHidden();
});
