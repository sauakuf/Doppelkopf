import { type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Mit SHOTS=Ordner entstehen Bildschirmfotos (zum Anschauen, nicht Teil der Prüfung). */
const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
};

const rules = { rematch: true };
const GAMES = [
  { id: 'skat', name: 'Skat', tricks: true, storage: { 'skat.tutorial.v1': '1', 'skat.setup.v1': { rounds: 2, levels: ['leicht', 'leicht'], rules: { ...rules, ramsch: true } } } },
  { id: 'bauernskat', name: 'Bauernskat', tricks: true, storage: { 'skat.tutorial.v1': '1', 'skat.bauern.setup.v1': { level: 'leicht', rules } } },
  { id: 'schafkopf', name: 'Schafkopf', tricks: true, storage: { 'schafkopf.rules.v1': '1', 'schafkopf.setup.v1': { rounds: 1, levels: ['leicht', 'leicht', 'leicht'], rules: { ...rules, allPass: 'ramsch' } } } },
  { id: 'stiche', name: 'Stiche ansagen', tricks: true, storage: { 'stiche.rules.v1': '1', 'stiche.setup.v1': { seats: 3, course: 'runter', top: 5, level: 'leicht', rules } } },
  { id: 'maumau', name: 'Mau-Mau', tricks: false, storage: { 'maumau.rules.v1': '1', 'maumau.setup.v1': { seats: 3, level: 'leicht', rules } } },
  { id: 'romme', name: 'Rommé', tricks: false, storage: { 'romme.rules.v1': '1', 'romme.setup.v1': { seats: 3, level: 'mittel', rules } } },
  { id: 'schwimmen', name: 'Schwimmen', tricks: false, storage: { 'schwimmen.rules.v1': '1', 'schwimmen.setup.v1': { seats: 3, level: 'leicht', rules } } },
] as const;

/** Ein eigener Zug; `other`: möglichst einen anderen als beim ersten Mal. */
async function step(page: Page, other: boolean): Promise<boolean> {
  const cards = page.locator('button.card.playable');
  for (const l of [
    page.getByRole('button', { name: 'Mau!' }),
    page.getByRole('group', { name: 'Farbe wünschen' }).getByRole('button', { name: 'Herz' }),
    page.locator('.bid-panel').getByRole('button', { name: /^(Passe|Weiter$)/ }),
    page.locator('.declare-panel .row button:enabled').first(),
    page.locator('.st-bids button:enabled, .bid-numbers button:enabled').first(),
    other ? cards.last() : cards.first(),
    page.locator('.mau-buttons').getByRole('button', { name: /ziehen$/ }),
    page.locator('.mau-buttons').getByRole('button', { name: 'Abwerfen', disabled: false }),
    other ? page.locator('.romme:has(.mau-buttons) .romme-hand button.card').last() : page.locator('.romme:has(.mau-buttons) .romme-hand button.card').first(),
    page.getByRole('button', { name: 'Weitergeben' }),
    ...['Behalten', other ? 'Schieben' : 'Klopfen', 'Schieben'].map((name) => page.getByRole('button', { name, exact: true, disabled: false })),
  ])
    // Klick direkt auf das Element: Auf dem Handy überdecken sich die Karten.
    if (await l.isVisible().catch(() => false)) return l.dispatchEvent('click', undefined, { timeout: 2000 }).then(() => true, () => false);
  return false;
}
async function play(page: Page, other = false) {
  const result = page.locator('.skat-result, .result, .st-result').first();
  for (let i = 0; i < 1200 && !(await result.isVisible()); i++) if (!(await step(page, other))) await page.waitForTimeout(80);
  await expect(result).toBeVisible();
}

for (const g of GAMES)
  test(`${g.name}: Revanche, Blatt speichern, nochmal spielen und vergleichen`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // Schwimmen (31 oder Feuer) und Rommé (alles auf einmal ausgelegt) können schon vor dem eigenen Zug enden, dann gibt es
    // nichts anzusehen oder zu speichern. Deshalb gibt es hier immer dieselben Karten, beim Rommé beginnt man damit selbst.
    if (g.id === 'schwimmen' || g.id === 'romme')
      await page.addInitScript(() => {
        const random = crypto.getRandomValues.bind(crypto);
        crypto.getRandomValues = (a) => (a instanceof Uint32Array && a.length === 1 ? (a.fill(5), a) : random(a));
      });
    const storage = Object.fromEntries(Object.entries(g.storage).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
    await freshStart(page, {}, { 'doppelkopf.game.v1': g.id, 'skat.prefs.v1': JSON.stringify({ deck: 'franzoesisch', tempo: 'schnell' }), ...storage });
    const setup = page.getByRole('dialog');
    await expect(setup.getByLabel(/Revanche mit gleichem Blatt erlauben/)).toBeChecked();
    await setup.getByLabel(/Revanche mit gleichem Blatt erlauben/).scrollIntoViewIfNeeded();
    await shot(page, `${g.id}-regeln`);
    await setup.getByRole('button', { name: /^(Mischen und geben|Austeilen)$/ }).click();
    await play(page);

    // Das Spiel noch einmal ansehen: Zug für Zug, Sprung und Ende.
    await page.getByRole('button', { name: 'Spiel ansehen' }).click();
    const watch = page.getByRole('dialog', { name: 'Spiel ansehen' });
    await expect(watch.getByText('Die Karten sind gegeben.')).toBeVisible();
    await watch.getByRole('button', { name: 'Nächster Zug' }).click();
    await expect(watch.getByText(/Zug 1 von/)).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(watch.getByText(/Zug 0 von/)).toBeVisible();
    await watch.getByRole('button', { name: g.tricks ? 'Stich vor' : 'Eigener Zug vor' }).click();
    await shot(page, `${g.id}-ansehen`);
    await watch.getByRole('button', { name: 'Zum Ende' }).click();
    await expect(watch.getByRole('button', { name: 'Nächster Zug' })).toBeDisabled();
    await shot(page, `${g.id}-ansehen-ende`);
    await watch.getByRole('button', { name: 'Schließen' }).click();
    await expect(watch).toHaveCount(0);

    // Dasselbe Spiel steht auch im Profil, mit dem Bericht unter der Wiederholung.
    await page.getByLabel('Menü und Einstellungen').click();
    await page.getByRole('button', { name: 'Mein Profil' }).click();
    await page.getByRole('button', { name: 'Profil ansehen' }).click();
    const profile = page.getByRole('dialog', { name: 'Mein Profil' });
    const row = profile.getByRole('region', { name: 'Letzte Spiele' }).locator('.pf-game');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('1 Runde');
    await row.click();
    await profile.getByRole('list', { name: 'Runden' }).getByRole('button').click();
    const game = page.getByRole('dialog', { name: new RegExp(`^${g.name}.* vom`) });
    await expect(game.getByText('Die Karten sind gegeben.')).toBeVisible();
    await expect(game.getByRole('region', { name: 'Bericht' }).getByRole('row').first()).toBeVisible();
    await shot(page, `${g.id}-profil`);
    await game.getByRole('button', { name: 'Schließen' }).click();
    await profile.getByRole('button', { name: 'Schließen' }).click();

    const save = page.getByRole('button', { name: 'Blatt speichern' });
    await save.click();
    await expect(page.getByText(/Auf diesem Gerät gespeichert/)).toBeVisible();
    // Versehentlich gespeichert: Noch einmal tippen nimmt es zurück.
    await page.getByRole('button', { name: 'Blatt gespeichert ✓', pressed: true }).click();
    await expect(page.getByText(/Blatt entfernt/)).toBeVisible();
    await save.click();
    await expect(page.getByText(/Auf diesem Gerät gespeichert/)).toBeVisible();
    await shot(page, `${g.id}-ende`);
    // Beim Schwimmen kann gleich im ersten Spiel niemand ausscheiden, also geht die Revanche überall.
    await page.getByRole('button', { name: 'Revanche, gleiches Blatt' }).click();
    await expect(page.getByText('Revanche: gleiche Karten')).toBeVisible();

    await page.getByLabel('Menü und Einstellungen').click();
    await page.getByRole('button', { name: 'Üben', exact: true }).click();
    await page.getByRole('button', { name: 'Gespeicherte Blätter' }).click();
    const list = page.getByRole('dialog', { name: 'Gespeicherte Blätter' });
    await expect(list.locator('.hands-list li')).toHaveCount(1);
    await list.getByRole('button', { name: 'Ansehen' }).click();
    await page.getByRole('dialog', { name: /^Spiel vom/ }).getByRole('button', { name: 'Schließen' }).click();
    await list.getByRole('button', { name: 'Nochmal spielen' }).click();
    await page.getByRole('button', { name: 'Karten aufnehmen' }).click();
    await expect(page.getByText(/^Gespeichertes Blatt vom/)).toBeVisible();
    await shot(page, `${g.id}-nochmal`);
    // Hier gibt es kein Zahnrad: In die Einstellungen geht es über die Pause.
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await page.getByRole('dialog', { name: 'Pause' }).getByRole('button', { name: 'Einstellungen' }).click();
    await page.getByRole('dialog', { name: 'Einstellungen' }).getByRole('button', { name: 'Fertig' }).click();
    await page.getByRole('dialog', { name: 'Pause' }).getByRole('button', { name: 'Weiterspielen' }).click();
    await play(page, true);
    await expect(save).toHaveCount(0);
    await page.getByRole('button', { name: 'Mit damals vergleichen' }).click();
    const cmp = page.getByRole('dialog', { name: 'Damals und jetzt' });
    await expect(cmp.getByText(/ statt .* für dich/)).toBeVisible();
    await expect(cmp.getByText(/hast du .*, damals|Alles lief genau wie damals/)).toBeVisible();
    await shot(page, `${g.id}-vergleich`);
    if (g.tricks && (await cmp.getByText(/, damals/).count())) await expect(cmp.locator('.cmp-tricks tbody tr img').first()).toBeVisible();
    await cmp.getByRole('button', { name: 'Zur Liste' }).click();
    await expect(list.getByText(/Nochmal gespielt/)).toBeVisible();
    await shot(page, `${g.id}-liste`);
    await list.getByRole('button', { name: 'Zurück zum Tisch' }).click();
    await expect(page.getByText('Revanche: gleiche Karten')).toBeVisible();
    expect(errors).toEqual([]);
  });
