import { type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

const storage = { 'dog.rules.v1': '1', 'doppelkopf.game.v1': 'dog', 'skat.prefs.v1': JSON.stringify({ tempo: 'schnell' }) };

/** Mit SHOTS=Ordner entstehen Bildschirmfotos (zum Anschauen, nicht Teil der Prüfung). */
const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-dog-${name}.png` });
};
const wide = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const over = (p: Page) => p.getByRole('button', { name: 'Revanche' });
const table = (p: Page) => p.evaluate(() => JSON.parse(localStorage.getItem('dog.table.v1')!));

/** Ein Schritt als Mensch; liefert, was gemacht wurde. */
async function step(p: Page): Promise<string> {
  const press = async (sel: string) => {
    const l = p.locator(sel).first();
    return (await l.isVisible()) && l.click({ timeout: 2000 }).then(() => true, () => false);
  };
  if (await press('.dog-actions button.primary:enabled')) return 'knopf';
  if (await press('.dog-target')) return 'ziehen';
  const picked = await p.locator('.dog-hand .card.picked').count();
  if (picked) {
    if (await press('.dog-pawn.can:not(.picked)')) return 'figur';
    if (await press('.dog-ranks button:enabled:not([aria-pressed="true"])')) return 'joker';
  }
  return (await press('.dog-hand .card.playable')) ? 'karte' : '';
}

test('Dog gegen Computer: aus der Spielauswahl, Karte weitergeben, ziehen, der Stand bleibt nach dem Neuladen', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await freshStart(page, {}, { 'skat.prefs.v1': storage['skat.prefs.v1'] });
  await page.getByRole('button', { name: 'Spiel wechseln' }).click();
  await page.getByRole('group', { name: 'Spiele' }).getByRole('button', { name: /^Dog/ }).click();
  await expect(page.getByRole('dialog', { name: 'So geht Dog' })).toBeVisible();
  await shot(page, 'regeln');
  await page.getByRole('button', { name: 'Alles klar' }).click();
  const setup = page.getByRole('dialog', { name: 'Neue Partie Dog' });
  await shot(page, 'neue-partie');
  await setup.getByRole('button', { name: 'Austeilen' }).click();
  await expect(page.locator('.dog-hand .card')).toHaveCount(6);
  await expect(page.locator('.dog-pawn')).toHaveCount(16);
  const done = new Set<string>();
  for (let i = 0; i < 1500 && !((await table(page)).round > 2 && done.has('ziehen')); i++) {
    const did = await step(page);
    done.add(did);
    if (!did) await page.waitForTimeout(40);
  }
  expect(done).toContain('ziehen');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const before = await table(page);
  await page.reload();
  expect((await table(page)).round).toBe(before.round);
  await expect(page.locator('.dog-pawn')).toHaveCount(16);
  expect(errors).toEqual([]);
});

for (const n of [2, 3, 4, 5, 6])
  test(`Dog: das Brett für ${n} passt auf den Bildschirm, und der letzte Zug gewinnt`, async ({ page }) => {
    await freshStart(page, {}, { ...storage, 'dog.setup.v1': JSON.stringify({ seats: n, level: 'mittel', teams: true }) });
    await page.getByRole('button', { name: 'Austeilen' }).click();
    const teams = n === 4 || n === 6;
    const length = n === 2 ? 64 : n * 16;
    await expect(page.locator('.dog-board .dog-cell:not(.goal)')).toHaveCount(length);
    await expect(page.locator('.dog-home')).toHaveCount(n);
    await expect(page.locator('.dog-pawn')).toHaveCount(n * (teams ? 4 : 5));
    // Weitergeben, damit alle Hände stehen, dann ein Brett kurz vor dem Ende einsetzen.
    await expect(page.locator('.dog-hand .card.playable').first()).toBeVisible();
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await page.evaluate(
      ([seats, L, pair]) => {
        const s = JSON.parse(localStorage.getItem('dog.table.v1')!);
        s.pawns = s.pawns.map((ps: number[], i: number) => {
          const gap = L / seats;
          const near = i === 0 ? [L + 3, L + 2, 5, L - 2] : pair && i === seats / 2 ? [L + 3, L + 2, L + 1, L] : [L + 3, (i * gap + 9) % L, i * gap, -1];
          return ps.length > 4 ? [...near, -1] : near;
        });
        Object.assign(s, { phase: 'play', turn: 0, gives: s.gives.map(() => null) });
        s.hands[0] = ['joker-1', 'herz-7', 'kreuz-A', 'karo-4', 'pik-B', 'herz-K'];
        localStorage.setItem('dog.table.v1', JSON.stringify(s));
      },
      [n, length, teams] as const,
    );
    // Der Tisch speichert beim Verlassen nicht noch einmal, deshalb gilt nach dem Neuladen das eingesetzte Brett.
    await page.reload();
    await page.locator('.dog-hand').getByRole('button', { name: 'Joker' }).click();
    await page.getByRole('button', { name: 'Ass', exact: true }).click();
    await shot(page, `brett-${n}`);
    expect(await wide(page)).toBeLessThanOrEqual(0);
    // Eine 4 bringt die Figur zwei Felder vor dem Start auf das zweite Zielfeld.
    await page.getByRole('button', { name: '4', exact: true }).click();
    await page.locator('.dog-pawn.can').last().click();
    await shot(page, `ziel-${n}`);
    await page.locator('.dog-target[aria-label*="ins Ziel"]').click();
    await expect.poll(async () => (await table(page)).pawns[0].filter((p: number) => p >= length).length).toBe(3);
    // Dann fehlt nur noch eine: gleich einsetzen und mit der 3 gewinnen.
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await page.evaluate((L) => {
      const s = JSON.parse(localStorage.getItem('dog.table.v1')!);
      s.pawns[0].splice(0, 4, L + 3, L + 2, L + 1, L - 2);
      Object.assign(s, { phase: 'play', turn: 0 });
      s.hands[0] = ['herz-3'];
      localStorage.setItem('dog.table.v1', JSON.stringify(s));
    }, length);
    await page.reload();
    await page.locator('.dog-hand .card').click();
    await page.locator('.dog-pawn.can').last().click();
    await page.locator('.dog-target[aria-label*="ins Ziel"]').click();
    await expect(page.getByText(teams ? /^Du gewinnst mit / : 'Du gewinnst!').first()).toBeVisible();
    await shot(page, `ende-${n}`);
    await over(page).click();
    await expect(page.locator('.dog-hand .card')).toHaveCount(6);
  });

test('Dog: eigene Karten auf der Hand und in den Regeln, in den Einstellungen umschaltbar aufs französische Blatt', async ({ page }) => {
  await freshStart(page, {}, storage);
  await page.getByRole('button', { name: 'Austeilen' }).click();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('dog.table.v1')!);
    Object.assign(s, { phase: 'play', turn: 0, gives: s.gives.map(() => null) });
    s.hands[0] = ['joker-1', 'herz-7', 'kreuz-A', 'karo-4', 'pik-B', 'herz-8'];
    localStorage.setItem('dog.table.v1', JSON.stringify(s));
  });
  await page.reload();
  const seven = page.locator('.dog-hand').getByRole('button', { name: 'Herz 7' }).locator('img');
  await expect(seven).toHaveAttribute('src', /^data:image\/svg/);
  await expect.poll(() => seven.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await shot(page, 'karten');
  const menu = async (name: string) => {
    await page.locator('.gear summary').click();
    await page.locator('.gear-pop').getByRole('button', { name, exact: true }).click();
  };
  await menu('Regeln lernen');
  await expect(page.locator('.dog-cards img')).toHaveCount(8);
  await shot(page, 'karten-regeln');
  await page.getByRole('button', { name: 'Alles klar' }).click();
  await menu('Einstellungen');
  const deck = page.getByRole('group', { name: 'Blatt', exact: true });
  await expect(deck.getByRole('button', { name: 'Dog-Karten' })).toHaveAttribute('aria-pressed', 'true');
  await shot(page, 'karten-einstellungen');
  await deck.getByRole('button', { name: 'Französisch' }).click();
  await expect(seven).toHaveAttribute('src', /herz-7-1\.webp$/);
});
