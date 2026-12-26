import { type Page, expect, test } from '@playwright/test';
import { freshStart, playSkat } from './helpers';

/** Skat-Einstellungen: Tutorial gesehen, schnelle Computer, dazu weitere Einträge. */
const skatStorage = (extra: Record<string, string> = {}, deck = 'franzoesisch') => ({
  'skat.tutorial.v1': '1',
  'skat.prefs.v1': JSON.stringify({ deck, tempo: 'schnell' }),
  ...extra,
});

async function switchGame(page: Page, name: 'Skat' | 'Bauernskat' | 'Doppelkopf') {
  await page.getByRole('button', { name: 'Spiel wechseln' }).click();
  await page.getByRole('group', { name: 'Spiele' }).getByRole('button', { name: new RegExp(`^${name}`) }).click();
}

/** Spielt (passend) weiter, auch über mehrere Spiele, bis `ready` eintritt, z. B. eine spielbare Karte in der eigenen Hand. */
async function playUntil(page: Page, ready: () => Promise<boolean>, deals = 12) {
  const next = page.getByRole('button', { name: 'Nächstes Spiel' });
  for (let deal = 0; deal < deals && !(await ready()); deal++) {
    await playSkat(page, async () => (await ready()) || (await page.locator('.skat-result').isVisible().catch(() => false)));
    if (!(await ready()) && (await next.isVisible().catch(() => false))) await next.click();
  }
  expect(await ready(), 'Zustand nicht erreicht').toBe(true);
}

test.describe('Skat', () => {
  test('Spielauswahl: von Doppelkopf zu Skat und zurück, jeder Spielstand bleibt', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await freshStart(page, {}, skatStorage());
    await expect(page.locator('button.card')).toHaveCount(12);
    await switchGame(page, 'Skat');
    await page.getByRole('button', { name: 'Mischen und geben' }).click();
    await expect(page.getByRole('heading', { name: 'Skat' })).toBeVisible();
    await expect(page.locator('.skat-hand button.card')).toHaveCount(10);
    await expect(page.getByLabel('Skat', { exact: true }).locator('img')).toHaveCount(2);
    await page.reload();
    await expect(page.locator('.skat-hand button.card')).toHaveCount(10);
    await switchGame(page, 'Doppelkopf');
    await expect(page.locator('button.card')).toHaveCount(12);
    expect(errors).toEqual([]);
  });

  test('ein ganzes Spiel bis zum Ergebnis, danach die Spielliste', async ({ page }) => {
    await freshStart(page, {}, skatStorage({ 'doppelkopf.game.v1': 'skat', 'skat.setup.v1': JSON.stringify({ rounds: 2, levels: ['leicht', 'leicht'], rules: { ramsch: true } }) }));
    await page.getByRole('button', { name: 'Mischen und geben' }).click();
    const next = page.getByRole('button', { name: 'Nächstes Spiel' });
    await playSkat(page, () => next.isVisible());
    await expect(page.locator('.skat-result')).toContainText(/gewinnt|verliert|gewinnst|verlierst|Ramsch|Durchmarsch|gepasst/);
    await next.click();
    await page.getByRole('button', { name: 'Spielliste' }).first().click();
    const sheet = page.getByRole('dialog', { name: 'Spielliste' });
    await expect(sheet.locator('tbody tr')).toHaveCount(1);
    await expect(sheet.getByText(/Wertung/)).toBeVisible();
  });

  for (const level of ['Großmeister', 'Gott'])
    test(`Stufe „${level}“: rechnet im Hintergrund, gibt Tipps und spielt ein ganzes Spiel`, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const worker = page.waitForEvent('worker');
      await freshStart(page, {}, { ...skatStorage(), 'doppelkopf.game.v1': 'skat', 'skat.prefs.v1': JSON.stringify({ deck: 'franzoesisch', tempo: 'schnell', tips: true }), 'skat.setup.v1': JSON.stringify({ rounds: 2, rules: { ramsch: true } }) });
      for (const pick of await page.locator('select').filter({ hasText: 'Großmeister' }).all()) await pick.selectOption({ label: level });
      await page.getByRole('button', { name: 'Mischen und geben' }).click();
      const tip = page.getByRole('button', { name: '💡 Tipp' });
      // Reizen erst beide Computer, rechnen sie auf langsamen Rechnern zusammen bis zu zehn Sekunden.
      await expect(tip).toBeVisible({ timeout: 30_000 });
      await tip.click();
      await expect(page.locator('.tipbar [role=status]')).toContainText(/sagen|Halten|Passen|Spielen/);
      expect((await worker).url()).toContain('bot-worker');
      const next = page.getByRole('button', { name: 'Nächstes Spiel' });
      await playSkat(page, () => next.isVisible());
      await expect(page.locator('.skat-result')).toBeVisible();
      expect(errors).toEqual([]);
    });

  test('Reizempfehlung: aus, bis man sie in den Einstellungen einschaltet', async ({ page }) => {
    await freshStart(page, {}, skatStorage({ 'doppelkopf.game.v1': 'skat', 'skat.setup.v1': JSON.stringify({ rounds: 2, levels: ['leicht', 'leicht'] }) }));
    await page.getByRole('button', { name: 'Mischen und geben' }).click();
    await playUntil(page, () => page.locator('.bid-panel').isVisible());
    await expect(page.locator('.bid-panel')).toContainText('Schätzung für dein Blatt');
    await page.getByLabel('Menü und Einstellungen').click();
    await page.getByRole('button', { name: 'Einstellungen', exact: true }).click();
    await page.getByRole('checkbox', { name: /Reizempfehlung zeigen/ }).check();
    await page.keyboard.press('Escape');
    const advice = page.locator('.bid-advice');
    await expect(advice).toContainText(/Empfehlung: (Weiter reizen|Spielen|Passen|Knapp, eher (weiter reizen|spielen|passen))\. Gewinnchance mit \d+: etwa \d+\s%/);
  });

  test('Bauernskat: nach dem Ende der Partie doch weiterspielen', async ({ page }) => {
    await freshStart(page, {}, skatStorage({ 'doppelkopf.game.v1': 'bauernskat' }));
    await page.getByRole('button', { name: 'Austeilen' }).click();
    // Partie auf ein Spiel kürzen, damit der Test nicht sechs Spiele braucht.
    await expect(page.locator('.stacks.mine')).toBeVisible();
    // Erst beim Neuladen ändern: Zieht vorher noch ein Computer, speichert die App ihren eigenen Stand darüber.
    await page.addInitScript(() => {
      const t = JSON.parse(localStorage.getItem('skat.bauern.v1')!);
      localStorage.setItem('skat.bauern.v1', JSON.stringify({ ...t, games: 1 }));
    });
    await page.reload();
    const close = page.getByRole('button', { name: 'Partie abschließen' });
    await playSkat(page, () => close.isVisible());
    await close.click();
    await page.getByLabel('Weitere Spiele').selectOption('2');
    await page.getByRole('button', { name: 'Doch weiterspielen' }).click();
    await expect(page.getByText('Spiel 2 von 3')).toBeVisible();
  });

  test('Skat: nach dem Ende der Liste doch weiterspielen', async ({ page }) => {
    await freshStart(page, {}, skatStorage({ 'doppelkopf.game.v1': 'skat', 'skat.setup.v1': JSON.stringify({ rounds: 2, levels: ['random', 'random'] }) }));
    await page.getByRole('button', { name: 'Mischen und geben' }).click();
    // Vorspulen: Das laufende Spiel ist das letzte der Liste.
    await expect(page.locator('.skat-hand button.card')).toHaveCount(10);
    // Erst beim Neuladen ändern: Zieht vorher noch ein Computer, speichert die App ihren eigenen Stand darüber.
    await page.addInitScript(() => {
      const t = JSON.parse(localStorage.getItem('skat.table.v1')!);
      t.session.dealsDone = 5;
      localStorage.setItem('skat.table.v1', JSON.stringify(t));
    });
    await page.reload();
    const close = page.getByRole('button', { name: 'Liste abschließen' });
    await playSkat(page, () => close.isVisible());
    await close.click();
    await page.getByLabel('Weitere Runden').selectOption('1');
    await page.getByRole('button', { name: 'Doch weiterspielen' }).click();
    await expect(page.getByText('Spiel 7 von 9')).toBeVisible();
    await expect(page.locator('.skat-hand button.card')).toHaveCount(10);
  });

  test('Alleinspieler: reizen, Skat aufnehmen, drücken und ansagen', async ({ page }) => {
    await freshStart(page, {}, skatStorage({ 'doppelkopf.game.v1': 'skat', 'skat.setup.v1': JSON.stringify({ rounds: 2, levels: ['random', 'random'] }) }));
    await page.getByRole('button', { name: 'Mischen und geben' }).click();
    // Immer weiterreizen bzw. halten, bis wir den Skat bekommen.
    const pickup = page.getByRole('button', { name: 'Skat aufnehmen' });
    for (let i = 0; i < 200 && !(await pickup.isVisible().catch(() => false)); i++) {
      const bid = page.locator('.bid-panel button.primary');
      if (await bid.isVisible().catch(() => false)) await bid.click();
      else await page.waitForTimeout(100);
    }
    await pickup.click();
    await expect(page.locator('.skat-hand button.card')).toHaveCount(12);
    const cards = page.locator('.skat-hand button.card.playable');
    await cards.nth(0).click();
    await cards.nth(1).click();
    await page.getByRole('button', { name: 'Drücken (2/2)' }).click();
    await page.getByRole('group', { name: 'Spielart' }).getByRole('button', { name: 'Grand' }).click();
    await page.getByRole('button', { name: 'Grand ansagen' }).click();
    await expect(page.locator('.contract', { hasText: /Du spielst Grand/ })).toBeVisible();
    await expect(page.locator('.skat-hand button.card')).toHaveCount(10);
  });

  test('Kartengröße: „Sehr groß“ macht die Karten größer, passt auf den Bildschirm und bleibt gemerkt', async ({ page, isMobile }) => {
    if (!isMobile) await page.setViewportSize({ width: 1920, height: 950 });
    // Mit Ramsch: Sonst endete die Liste ohne eine einzige Karte, wenn sechsmal hintereinander alle passen.
    await freshStart(page, {}, skatStorage({ 'doppelkopf.game.v1': 'skat', 'skat.setup.v1': JSON.stringify({ rounds: 2, levels: ['random', 'random'], rules: { ramsch: true } }) }));
    await page.getByRole('button', { name: 'Mischen und geben' }).click();
    const width = () => page.locator('.skat-hand .card img').first().evaluate((e) => (e as HTMLElement).offsetWidth);
    await expect(page.locator('.skat-hand button.card')).toHaveCount(10);
    const before = await width();
    await page.getByLabel('Menü und Einstellungen').click();
    await page.getByRole('button', { name: 'Einstellungen', exact: true }).click();
    const dlg = page.getByRole('dialog', { name: 'Einstellungen' });
    await dlg.getByPlaceholder('Einstellung suchen …').fill('Kartengröße');
    await dlg.getByRole('group', { name: 'Kartengröße' }).getByRole('button', { name: 'Sehr groß' }).click();
    await page.keyboard.press('Escape');
    expect(await width()).toBeGreaterThan(before * (isMobile ? 1.2 : 1.6));
    await page.reload();
    await expect(page.locator('.skat-hand button.card')).toHaveCount(10);
    expect(await width()).toBeGreaterThan(before * (isMobile ? 1.2 : 1.6));
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    // Beim Spielen liegt der Stich frei über der eigenen Hand.
    await playUntil(page, () => page.locator('.trick .tc').first().isVisible());
    const trick = (await page.locator('.trick').boundingBox())!;
    const me = (await page.locator('.me').boundingBox())!;
    expect(trick.y + trick.height).toBeLessThanOrEqual(me.y);
  });

  test('Einstellungen: nur was bei Skat wirkt, dazu Blatt, Tempo und Reizen', async ({ page }) => {
    await freshStart(page, {}, skatStorage({ 'doppelkopf.game.v1': 'skat', 'skat.setup.v1': JSON.stringify({ rounds: 2, levels: ['random', 'random'] }) }));
    await page.getByRole('button', { name: 'Mischen und geben' }).click();
    await page.locator('details.gear > summary').click();
    await page.getByRole('button', { name: 'Einstellungen' }).click();
    const dlg = page.getByRole('dialog', { name: 'Einstellungen' });
    await expect(dlg.getByRole('group', { name: 'Blatt' })).toBeVisible();
    await expect(dlg.getByText('Beim Reizen Zahl eintippen')).toBeVisible();
    await expect(dlg.getByText('Ton bei Ansagen')).toHaveCount(0);
    await dlg.getByPlaceholder('Einstellung suchen …').fill('Handkarten');
    await expect(dlg.getByText('kein Treffer').first()).toBeVisible();
    await dlg.getByPlaceholder('Einstellung suchen …').fill('Hintergrund');
    await dlg.getByRole('button', { name: /Billardblau/ }).click();
    await expect(page.locator('html')).toHaveAttribute('data-tone', 'dark');
  });

  test('Karte legen mit Bestätigung: erster Tipp hebt an, zweiter legt', async ({ page }) => {
    await freshStart(page, { confirmPlay: true }, skatStorage({ 'doppelkopf.game.v1': 'skat', 'skat.setup.v1': JSON.stringify({ rounds: 2, levels: ['random', 'random'], rules: { ramsch: true } }) }));
    await page.getByRole('button', { name: 'Mischen und geben' }).click();
    const playable = page.locator('.skat-hand button.card.playable');
    await playUntil(page, () => playable.first().isVisible().catch(() => false));
    const before = await page.locator('.skat-hand button.card').count();
    // Die Hilfsschleife tippt selbst Karten an: Ist schon eine angehoben, prüfen wir mit ihr weiter.
    if ((await page.locator('.skat-hand button.card.lifted').count()) === 0) await playable.first().click();
    await expect(page.locator('.skat-hand button.card.lifted')).toHaveCount(1);
    await expect(page.locator('.skat-hand button.card')).toHaveCount(before);
    await page.locator('.skat-hand button.card.lifted').click();
    await expect(page.locator('.skat-hand button.card')).toHaveCount(before - 1);
  });

  test('Reizen: weitere Reizwerte aufklappen und eine Reizzahl eintippen', async ({ page }) => {
    const storage = skatStorage({ 'doppelkopf.game.v1': 'skat', 'skat.setup.v1': JSON.stringify({ rounds: 8, levels: ['random', 'random'] }) });
    storage['skat.prefs.v1'] = JSON.stringify({ deck: 'franzoesisch', tempo: 'schnell', bidInput: true });
    await freshStart(page, {}, storage);
    await page.getByRole('button', { name: 'Mischen und geben' }).click();
    // Bis wir selbst reizen dürfen (und nicht nur hören): sonst passen und weiterspielen.
    const more = page.locator('.bid-panel').getByRole('button', { name: 'Mehr …' });
    await playUntil(page, () => more.isVisible().catch(() => false));
    await expect(page.locator('.bid-values button')).toHaveCount(6);
    await more.click();
    expect(await page.locator('.bid-values button').count()).toBeGreaterThan(10);
    await page.getByRole('button', { name: 'Weniger' }).click();
    const input = page.getByLabel('Reizzahl eingeben');
    // Eine Zahl, die kein Reizwert ist: wird auf den nächsten erlaubten Wert gehoben.
    const legal = new Set([18, 20, 22, 23, 24, 27, 30, 33, 35, 36, 40, 44, 45, 46, 48, 50]);
    let n = Number(await input.getAttribute('min')) + 1;
    while (legal.has(n)) n++;
    await input.fill(String(n));
    await expect(page.locator('.bid-input')).toContainText('ist kein Reizwert');
    await page.locator('.bid-input button[type=submit]').click();
    await expect(page.locator('.me .badge.said, .badge.said').filter({ hasText: /sagst/ })).toBeVisible();
  });

  test('Reizen am PC: die Karten der Mitspieler bleiben stehen, wenn „Mehr …“ aufklappt und das Feld verschwindet', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'nur in der PC-Ansicht');
    await page.setViewportSize({ width: 1920, height: 950 });
    await freshStart(page, {}, skatStorage({ 'doppelkopf.game.v1': 'skat', 'skat.setup.v1': JSON.stringify({ rounds: 8, levels: ['random', 'random'] }) }));
    await page.getByRole('button', { name: 'Mischen und geben' }).click();
    const panel = page.locator('.bid-panel');
    const more = panel.getByRole('button', { name: 'Mehr …' });
    await playUntil(page, () => more.isVisible().catch(() => false));
    const tops = () => page.locator('.opp .backs').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    const before = await tops();
    expect(before).toHaveLength(2);
    await more.click();
    await expect(panel.getByRole('button', { name: 'Weniger' })).toBeVisible();
    expect(await tops()).toEqual(before);
    await panel.getByRole('button', { name: 'Passe' }).click();
    await expect(panel).toHaveCount(0);
    expect(await tops()).toEqual(before);
  });

  test('Skat zu fünft (alle spielen): Voll und Leer, drücken mit drei Karten, Spiel bis zum Ergebnis', async ({ page }) => {
    await freshStart(page, {}, skatStorage({ 'doppelkopf.game.v1': 'skat', 'skat.setup.v1': JSON.stringify({ rounds: 2, levels: ['random', 'random', 'random', 'random'] }) }));
    await page.getByRole('group', { name: 'Tisch' }).getByRole('button', { name: /Zu fünft, alle spielen/ }).click();
    await expect(page.getByText('Ihr seid zu fünft')).toBeVisible();
    await page.getByRole('button', { name: 'Mischen und geben' }).click();
    await expect(page.locator('.skat-hand button.card')).toHaveCount(9);
    await expect(page.locator('.opp')).toHaveCount(4);
    // Reizhilfe: Knopf am Tisch, mit den Werten für sechs Farben.
    await page.getByRole('button', { name: 'Reizhilfe' }).click();
    const help = page.getByRole('dialog', { name: 'Reizhilfe zu fünft' });
    await expect(help.getByRole('row', { name: /^Voll/ })).toContainText('26');
    await expect(help.locator('.reiz-table tbody tr')).toHaveCount(7);
    await help.getByRole('button', { name: 'Schließen' }).click();
    await expect(help).toHaveCount(0);
    const pickup = page.getByRole('button', { name: 'Skat aufnehmen' });
    for (let i = 0; i < 200 && !(await pickup.isVisible().catch(() => false)); i++) {
      const bid = page.locator('.bid-panel button.primary');
      if (await bid.isVisible().catch(() => false)) await bid.click();
      else await page.waitForTimeout(100);
    }
    await pickup.click();
    await expect(page.locator('.skat-hand button.card')).toHaveCount(12);
    const cards = page.locator('.skat-hand button.card.playable');
    for (let i = 0; i < 3; i++) await cards.nth(i).click();
    await page.getByRole('button', { name: 'Drücken (3/3)' }).click();
    const kinds = page.getByRole('group', { name: 'Spielart' });
    await expect(kinds.getByRole('button', { name: 'Voll' })).toBeVisible();
    await expect(kinds.getByRole('button', { name: 'Leer' })).toBeVisible();
    await kinds.getByRole('button', { name: 'Grand' }).click();
    await page.getByRole('button', { name: 'Grand ansagen' }).click();
    await expect(page.locator('.contract', { hasText: /Du spielst Grand/ })).toBeVisible();
    await expect(page.locator('.skat-hand button.card')).toHaveCount(9);
    const next = page.getByRole('button', { name: 'Nächstes Spiel' });
    await playSkat(page, () => next.isVisible());
    await expect(page.locator('.skat-result')).toContainText(/Du (gewinnst|verlierst) Grand/);
  });

  test('Skat zu fünft mit Partner: Option einschalten, die Regelvorlage lässt sie an', async ({ page }) => {
    await freshStart(page, {}, skatStorage());
    await switchGame(page, 'Skat');
    const partner = page.getByRole('checkbox', { name: /^Mit Partner/ });
    await expect(partner).toHaveCount(0);
    await page.getByRole('button', { name: /^Zu fünft, alle spielen/ }).click();
    await partner.check();
    await page.getByRole('button', { name: /^Kneipe/ }).click();
    await expect(partner).toBeChecked();
    // Gekoppelte Regler: Augen und Siegchance ziehen sich gegenseitig mit, je Spielart getrennt.
    const solo = page.getByRole('group', { name: 'Gewinngrenze allein gegen vier' });
    await expect(solo.getByRole('slider', { name: 'Gewonnen ab' })).toHaveValue('61');
    const chance = Number(await solo.getByRole('slider', { name: 'Siegchance' }).inputValue());
    await solo.getByRole('slider', { name: 'Gewonnen ab' }).fill('80');
    await expect(solo.getByRole('slider', { name: 'Siegchance' })).not.toHaveValue(String(chance));
    await solo.getByRole('slider', { name: 'Siegchance' }).fill(String(chance));
    await expect(solo.getByRole('slider', { name: 'Gewonnen ab' })).toHaveValue(/^6[0-2]$/);
    await expect(page.getByRole('group', { name: 'Gewinngrenze mit Partner' }).getByRole('slider', { name: 'Gewonnen ab' })).toHaveValue('91');
    await page.getByRole('button', { name: 'Mischen und geben' }).click();
    await playSkat(page, () => page.locator('.skat-result').isVisible());
  });
});

test.describe('Bauernskat', () => {
  test('ein Spiel mit deutschem Blatt bis zum Ergebnis', async ({ page }) => {
    await freshStart(page, {}, skatStorage({ 'doppelkopf.game.v1': 'bauernskat' }, 'deutsch'));
    await page.getByRole('button', { name: 'Austeilen' }).click();
    await expect(page.locator('.stacks .stack')).toHaveCount(16);
    const next = page.getByRole('button', { name: /^Nächstes Spiel$|^Partie abschließen$/ });
    await playSkat(page, () => next.isVisible(), 800);
    await expect(page.locator('.skat-result')).toContainText(/gewinn|verlier|Ramsch|gepasst/);
  });
});
