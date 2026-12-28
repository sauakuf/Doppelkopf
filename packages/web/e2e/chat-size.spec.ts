import { type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Chat an der oberen linken Ecke größer ziehen: Tisch und eigene Karten bleiben stehen und bedienbar, die Größe bleibt gemerkt. */
const box = async (page: Page, sel: string) => (await page.locator(sel).boundingBox())!;

async function dragCorner(page: Page, dx: number, dy: number) {
  const g = await box(page, '.chat-grip');
  const x = g.x + 10;
  const y = g.y + 10;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
}

const MOBILE = 'Unter dem Tisch hat der Chat schon die volle Breite.';

for (const [w, h] of [[1280, 800], [1920, 1300]] as const)
  test(`Chat größer ziehen bei ${w}×${h}`, async ({ page, isMobile }) => {
    test.skip(isMobile, MOBILE);
    await page.setViewportSize({ width: w, height: h });
    await freshStart(page);
    await expect(page.locator('.chat')).toBeVisible();
    const grip = page.locator('.chat-grip');
    const reset = page.getByRole('button', { name: 'Normale Größe' });
    await expect(reset).toBeHidden();
    const board = async () => [await box(page, '.table'), await box(page, '.trickzone'), await box(page, '.opp.right .seatinfo'), await box(page, '.me .hands')];
    // Erst wenn der Tisch auf einen selbst wartet, steht er still.
    const gesund = page.getByRole('button', { name: 'Gesund', exact: true });
    await expect(gesund).toBeVisible({ timeout: 20_000 });
    const before = await box(page, '.chat');
    expect(before.width).toBe(270);
    const still = await board();
    const bottom = before.y + before.height;
    /** Unten in der Ecke, Tisch unverändert, eigene Karten und Frage frei, Punktestand darüber. */
    const inPlace = async () => {
      const c = await box(page, '.chat');
      expect(Math.abs(c.y + c.height - bottom)).toBeLessThanOrEqual(1);
      expect(c.x + c.width).toBeCloseTo(before.x + before.width, 0);
      expect(await board()).toEqual(still);
      const last = await box(page, '.me .hand:last-child button.card:last-child');
      expect(c.x).toBeGreaterThanOrEqual(last.x + last.width);
      const panel = await box(page, '.res-panel');
      expect(c.x).toBeGreaterThanOrEqual(panel.x + panel.width);
      const scores = await box(page, '.scores');
      expect(scores.y + scores.height).toBeLessThanOrEqual(c.y);
      expect(await page.locator('.sidecol').evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
      return c;
    };

    await dragCorner(page, -40, -60);
    const big = await inPlace();
    expect(Math.abs(big.width - 310)).toBeLessThanOrEqual(1);
    await page.reload();
    await expect(gesund).toBeVisible({ timeout: 20_000 });
    await expect.poll(() => box(page, '.chat')).toEqual(big);

    // Weit über den Platz hinaus, dann nur nach unten: Breite bleibt, der Chat rutscht nicht weg und schwebt nicht.
    await dragCorner(page, -900, -900);
    const max = await inPlace();
    expect(max.width).toBeGreaterThanOrEqual(big.width);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/chat-max-${w}.png` });
    await dragCorner(page, 0, 900);
    const flat = await inPlace();
    expect(flat.width).toBe(max.width);
    expect(Math.abs(flat.height - before.height)).toBeLessThanOrEqual(1);

    // Im breiten Teil lässt sich schreiben: Nichts Unsichtbares vom Tisch liegt davor.
    await page.getByLabel('Nachricht').click({ position: { x: 5, y: 10 } });

    // Die Pfeiltasten ändern die Größe auch, Doppelklick oder „Normale Größe“ stellen sie zurück.
    await grip.focus();
    await page.keyboard.press('ArrowRight');
    expect(Math.abs((await box(page, '.chat')).width - max.width + 24)).toBeLessThanOrEqual(1);
    await grip.dblclick();
    expect(await box(page, '.chat')).toEqual(before);
    await dragCorner(page, -40, -60);
    await reset.click();
    expect(await box(page, '.chat')).toEqual(before);
    await expect(reset).toBeHidden();

    // Kleiner als normal geht nicht.
    await dragCorner(page, 80, 80);
    const small = await box(page, '.chat');
    expect(small.width).toBe(before.width);
    expect(Math.abs(small.height - before.height)).toBeLessThanOrEqual(1);
  });

test('Eine gespeicherte Lage aus der alten Fassung gilt nicht mehr', async ({ page, isMobile }) => {
  test.skip(isMobile, MOBILE);
  await freshStart(page, {}, { 'doppelkopf.chat-size.v1': '{"w":448,"h":648}' });
  await expect(page.locator('.chat')).toBeVisible();
  expect((await box(page, '.chat')).width).toBe(270);
});

test('Auf dem Handy gibt es keinen Griff', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Nur schmal.');
  await freshStart(page);
  await expect(page.locator('.chat')).toBeVisible();
  await expect(page.locator('.chat-grip')).toBeHidden();
});
