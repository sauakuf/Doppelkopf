import { type Page, expect } from '@playwright/test';

/** Frischer Start: Tutorial-Angebot übersprungen, Animationen aus, keine Sperrzeit nach dem Stich; `storage` setzt weitere Einträge. */
export async function freshStart(page: Page, prefs: Record<string, unknown> = {}, storage: Record<string, string> = {}, url = '/') {
  await page.addInitScript(
    ([p, st]) => {
      if (!sessionStorage.getItem('e2e-init')) {
        localStorage.clear();
        localStorage.setItem('doppelkopf.prefs.v1', JSON.stringify({ animate: false, blockSeconds: 0, reportDelaySec: 0, ...p }));
        // Der Vorschlag für ein Konto stünde sonst jedem Gast im Weg; wer ihn prüft, setzt den Eintrag auf null.
        localStorage.setItem('doppelkopf.kontofrage.v1', '"nie"');
        for (const [k, v] of Object.entries(st)) localStorage.setItem(k, v);
        sessionStorage.setItem('e2e-init', '1');
      }
    },
    [prefs, storage] as const,
  );
  await page.goto(url);
  const skip = page.getByRole('button', { name: 'Ich kenne die Regeln' });
  if (await skip.isVisible().catch(() => false)) await skip.click();
}

/** Tempo der Computergegner auf „schnell“ stellen: kürzere Denkpausen, sonst dasselbe Spiel. */
export async function fastBots(page: Page) {
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Einstellungen', exact: true }).click();
  const dlg = page.getByRole('dialog', { name: 'Einstellungen' });
  await dlg.getByRole('combobox', { name: /^Tempo/ }).selectOption('schnell');
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
}

/** Spielt als Mensch weiter (gesund melden, keine Armut mitnehmen, erste spielbare Karte), bis die Bedingung erfüllt ist. */
export async function playUntil(page: Page, done: () => Promise<boolean>, maxSteps = 400) {
  for (let i = 0; i < maxSteps; i++) {
    if (await done()) return;
    const gesund = page.getByRole('button', { name: 'Gesund', exact: true });
    if (await gesund.isVisible().catch(() => false)) {
      // Online kommt die Antwort des Servers etwas später: Der Knopf vom ersten Klick kann gerade verschwinden.
      await gesund.click({ timeout: 2000 }).catch(() => undefined);
      continue;
    }
    const decline = page.getByRole('dialog', { name: 'Armut mitnehmen?' }).getByRole('button', { name: 'Ablehnen' });
    if (await decline.isVisible().catch(() => false)) {
      await decline.click({ timeout: 2000 }).catch(() => undefined);
      continue;
    }
    const card = page.locator('button.card.playable').first();
    if (await card.isVisible().catch(() => false)) {
      // Über die Tastatur legen: auf dem Handy überdecken sich die Karten im Fächer. Die letzte Karte kann gerade verschwinden.
      await card.focus({ timeout: 2000 }).catch(() => undefined);
      await page.keyboard.press('Enter').catch(() => undefined);
      continue;
    }
    await page.waitForTimeout(150);
  }
  expect(await done(), 'Spielende nicht erreicht').toBe(true);
}

/** Spielt Skat als Mensch: reizt nicht (Passe), legt die erste erlaubte Karte, bis die Bedingung erfüllt ist. */
export async function playSkat(page: Page, done: () => Promise<boolean>, maxSteps = 600) {
  for (let i = 0; i < maxSteps; i++) {
    if (await done()) return;
    const pass = page.locator('.bid-panel').getByRole('button', { name: /^Passe/ });
    if (await pass.isVisible().catch(() => false)) {
      await pass.click();
      continue;
    }
    const weiter = page.getByRole('button', { name: 'Weitergeben' });
    if (await weiter.isVisible().catch(() => false)) {
      await weiter.click();
      continue;
    }
    const card = page.locator('.skat-hand button.card.playable, .stacks.mine button.card.playable').first();
    if (await card.isVisible().catch(() => false)) {
      await card.focus({ timeout: 2000 }).catch(() => undefined);
      await page.keyboard.press('Enter').catch(() => undefined);
      continue;
    }
    const decl = page.locator('.declare-panel .row button').first();
    if (await decl.isVisible().catch(() => false)) {
      await decl.click();
      continue;
    }
    await page.waitForTimeout(150);
  }
  expect(await done(), 'Spielende nicht erreicht').toBe(true);
}

/** Im offenen Dialog ein Spielerkonto anlegen und die Seiten danach überspringen. */
export async function createAccount(p: Page) {
  // Im Warteraum des Stammtischs steht darunter noch derselbe Knopf.
  await p.getByRole('button', { name: 'Konto anlegen' }).last().click();
  const code = p.getByRole('group', { name: 'Sichere deinen Anmeldecode' });
  await code.getByLabel('Ich habe den Code gesichert').check();
  await code.getByRole('button', { name: 'Weiter' }).click();
  await p.getByRole('button', { name: 'Einrichtung abschließen' }).click();
}
