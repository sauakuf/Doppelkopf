import { expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Emojis am Online-Tisch: Die Auswahl aus den Einstellungen steht im Menü, und Gewähltes kommt am Tisch an. */
test('Eigene Emojis auswählen und am Online-Tisch schicken', async ({ page }) => {
  await freshStart(page);
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Mit anderen spielen' }).click();
  await page.getByRole('button', { name: 'Online spielen' }).click();
  const online = page.getByRole('dialog', { name: /online spielen/i });
  await online.getByLabel('Dein Name').fill('Till');
  await online.getByRole('button', { name: /Über eigenen Server/ }).click();
  await online.getByLabel('Serveradresse').fill('http://127.0.0.1:8799');
  await online.getByRole('button', { name: /Der Server \(geheim\)/ }).click();
  await online.getByRole('button', { name: 'Tisch eröffnen' }).click();
  await page.getByRole('button', { name: 'Spiel starten' }).click();
  await page.getByRole('button', { name: 'Los geht’s' }).click();

  const open = page.getByRole('button', { name: 'Emoji schicken' });
  const items = page.getByRole('menu').getByRole('menuitem');
  await open.click();
  await expect(items).toHaveCount(13);
  await expect(items.first()).toHaveText('🙂');
  await open.click();

  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Einstellungen', exact: true }).click();
  const dlg = page.getByRole('dialog', { name: 'Einstellungen' });
  await dlg.getByLabel('Einstellung suchen').fill('emote');
  const pool = dlg.getByRole('group', { name: 'Emojis zur Auswahl' });
  await pool.getByRole('button', { name: '😴' }).click();
  for (const e of ['🍺', '🦊', '🏆', '🎉']) await pool.getByRole('button', { name: e }).click();
  // 16 sind gewählt, mehr geht nicht.
  await expect(pool.getByRole('button', { name: '👻' })).toBeDisabled();
  if (process.env.SHOTS) await dlg.screenshot({ path: `${process.env.SHOTS}/einstellung-${test.info().project.name}.png` });
  await dlg.getByRole('button', { name: 'Fertig' }).click();

  await open.click();
  await expect(items).toHaveCount(16);
  await expect(page.getByRole('menuitem', { name: '😴' })).toHaveCount(0);
  await expect(items.first()).toBeInViewport({ ratio: 1 });
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/menue-${test.info().project.name}.png` });
  await page.getByRole('menuitem', { name: '🦊' }).click();
  await expect(page.getByRole('img', { name: 'Emoji 🦊' })).toBeVisible();

  // Handy quer: Auch vier Reihen bleiben im Bild.
  if (test.info().project.name === 'handy') {
    await page.setViewportSize({ width: 740, height: 360 });
    await open.click();
    await expect(items.first()).toBeInViewport({ ratio: 1 });
    await expect(items.last()).toBeInViewport({ ratio: 1 });
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/menue-quer.png` });
  }
});
