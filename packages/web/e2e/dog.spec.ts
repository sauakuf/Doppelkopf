import { type Browser, type Page, expect, test } from '@playwright/test';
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
  const press = async (sel: string, force = false) => {
    const l = p.locator(sel).first();
    return (await l.isVisible()) && l.click({ timeout: 2000, force }).then(() => true, () => false);
  };
  if (await press('.dog-actions button.primary:enabled')) return 'knopf';
  // Auf dem Brett an die Stelle tippen wie mit dem Finger: Eine Figur davor darf die gemeinte verdecken, dann zählt die nächste, die gerade geht.
  if (await press('.dog-target', true)) return 'ziehen';
  const picked = await p.locator('.dog-hand .card.picked').count();
  if (picked) {
    if (await press('.dog-pawn.can:not(.picked)', true)) return 'figur';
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
    await page.locator('.dog-ranks').getByRole('button', { name: '1/11', exact: true }).click();
    await shot(page, `brett-${n}`);
    expect(await wide(page)).toBeLessThanOrEqual(0);
    // Eine 4 bringt die Figur zwei Felder vor dem Start auf das zweite Zielfeld.
    await page.locator('.dog-ranks').getByRole('button', { name: '4', exact: true }).click();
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

async function newPage(browser: Browser, extra: Record<string, string> = {}) {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL } = test.info().project.use;
  const page = await (await browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL })).newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await freshStart(page, {}, { 'skat.prefs.v1': storage['skat.prefs.v1'], ...extra });
  return { page, errors };
}

async function openOnline(page: Page, name: string) {
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Mit anderen spielen' }).click();
  await page.getByRole('button', { name: 'Online spielen' }).click();
  const dlg = page.getByRole('dialog', { name: /online spielen/i });
  await dlg.getByLabel('Dein Name').fill(name);
  await dlg.getByRole('button', { name: /Über eigenen Server/ }).click();
  await dlg.getByLabel('Serveradresse').fill('http://127.0.0.1:8799');
  return dlg;
}

for (const secret of [false, true])
  test(`Dog online${secret ? ' am Server-Tisch (geheim), mit Zuschauer' : ''}: zwei Menschen als Partner und zwei Computer`, async ({ browser }) => {
    const host = await newPage(browser, storage);
    const guest = await newPage(browser);
    const both = [host.page, guest.page];
    await host.page.getByRole('button', { name: 'Austeilen' }).click();
    const dlg = await openOnline(host.page, 'Till');
    if (secret) await dlg.getByRole('button', { name: /Der Server \(geheim\)/ }).click();
    await dlg.getByRole('button', { name: 'Tisch eröffnen' }).click();
    await expect(host.page.locator('.room-code')).toHaveText(/^[A-Z0-9]{6}$/);
    const code = (await host.page.locator('.room-code').textContent())!.trim();
    const join = await openOnline(guest.page, 'Anna');
    await join.getByLabel('Spielcode').fill(code);
    await join.getByRole('button', { name: 'Beitreten' }).click();
    await expect(guest.page.getByRole('dialog', { name: `Dog-Tisch ${code}` })).toBeVisible();
    await expect(host.page.locator('.lobby')).toContainText('Anna');
    const partner = host.page.getByLabel('Partner von Till');
    await expect(partner.locator('option')).toHaveText(['Anna', 'ein Computer']);
    await partner.scrollIntoViewIfNeeded();
    await shot(host.page, `lobby${secret ? '-geheim' : ''}`);
    await host.page.getByRole('button', { name: 'Spiel starten' }).click();
    for (const [p, name] of [[host.page, 'Anna'], [guest.page, 'Till']] as const) {
      await expect(p.getByRole('heading', { name: 'Dog' })).toBeVisible();
      await expect(p.locator('.dog-hand .card')).toHaveCount(6);
      await expect(p.locator('.seatinfo', { hasText: 'Partner' })).toContainText(name);
      expect(await wide(p)).toBeLessThanOrEqual(0);
    }
    // Die gewählte Karte bleibt gewählt, während die anderen schon weitergeben.
    await host.page.locator('.dog-hand .card').first().click();
    await guest.page.locator('.dog-hand .card').first().click();
    await guest.page.getByRole('button', { name: / weitergeben$/ }).click();
    await expect(guest.page.getByText('Die anderen geben noch Karten weiter …')).toBeVisible();
    await host.page.waitForTimeout(500);
    await host.page.getByRole('button', { name: / weitergeben$/ }).click();
    await expect(host.page.locator('.dog-hand .card')).toHaveCount(6);

    if (secret) {
      const ben = await newPage(browser);
      const look = await openOnline(ben.page, 'Ben');
      await look.getByLabel('Spielcode').fill(code);
      await look.getByRole('button', { name: 'Zuschauen' }).click();
      const open = ben.page.getByRole('group', { name: /^Karten von / });
      await expect(open).toHaveCount(4);
      for (const p of both) {
        await expect(p.locator('.watchers')).toBeVisible();
        await expect(p.locator('.watchers')).toContainText('Schaut zu: Ben (alle Karten)');
        expect(await wide(p)).toBeLessThanOrEqual(0);
      }
      expect(await wide(ben.page)).toBeLessThanOrEqual(0);
      await shot(ben.page, 'zuschauen');
      await ben.page.getByLabel('Karten zeigen').selectOption({ label: 'nur von Anna' });
      await expect(open).toHaveCount(1);
      await expect(open).toContainText('Anna');
      await expect(ben.page.locator('.dog-players .seatinfo').first()).toContainText('Anna');
      expect(ben.errors).toEqual([]);
    }

    // Reihum ziehen, bis beide Menschen dran waren. Die Liste hält die letzten Züge fest, auch wenn die Computer gleich danach
    // ziehen, und nennt auch, wer nicht ziehen konnte.
    const played = new Set<string>();
    for (let i = 0; i < 600 && !(played.has('Du') && played.has('Anna')); i++) {
      for (const p of both) await step(p);
      for (const name of await host.page.locator('.dog-log li b').allTextContents()) played.add(name.trim());
      await host.page.waitForTimeout(50);
    }
    expect([...played]).toEqual(expect.arrayContaining(['Du', 'Anna']));
    await shot(guest.page, 'online');
    await guest.page.close();
    await host.page.getByRole('button', { name: 'Durch Computer ersetzen?' }).click();
    await expect(host.page.getByText(/Anna ist nicht verbunden, ein Computer spielt solange/)).toBeVisible();
    expect([...host.errors, ...guest.errors]).toEqual([]);
  });

test('Dog: Tutorial aus den Regeln, alle Lektionen bis zum Ende, die eigene Partie bleibt', async ({ page }) => {
  await freshStart(page, {}, { ...storage, 'dog.rules.v1': '' });
  await page.getByRole('button', { name: 'Tutorial starten' }).click();
  const lesson = page.locator('.dog-lesson');
  const card = (name: string) => page.locator('.dog-hand').getByRole('button', { name, exact: true }).click();
  const target = (label: string | RegExp) => page.locator('.dog-target').and(page.getByRole('button', { name: label })).click();
  const next = async (n: number) => {
    await expect(lesson).toContainText('Richtig!');
    expect(await wide(page)).toBeLessThanOrEqual(0);
    await lesson.getByRole('button', { name: 'Weiter' }).click();
    await expect(lesson.getByRole('combobox', { name: 'Lektion' })).toHaveValue(String(n - 1));
    await shot(page, `lektion-${n}`);
  };
  await shot(page, 'lektion-1');
  // Aufgabe, Brett und Hand passen ohne Scrollen auf den Bildschirm.
  await expect(page.locator('.dog-hand .card').last()).toBeInViewport({ ratio: 0.9 });

  // Erst eine unpassende Karte: erklärt und noch einmal.
  await card('5');
  await page.getByRole('button', { name: '5 weitergeben' }).click();
  await expect(lesson).toContainText('Nicht ganz.');
  await shot(page, 'lektion-1-falsch');
  await lesson.getByRole('button', { name: 'Noch einmal' }).click();
  await card('13');
  await page.getByRole('button', { name: '13 weitergeben' }).click();
  await next(2);
  await card('13');
  await target('heraus');
  await next(3);
  await card('8');
  await target(/Ingrid heim/);
  await next(4);
  await page.getByRole('button', { name: 'Alle Karten abgeben' }).click();
  await next(5);
  await card('4');
  await target('4 zurück');
  await next(6);
  await card('6');
  await target(/ins Ziel/);
  await next(7);
  await card('Tauschkarte');
  await page.locator('.dog-pawn.can[data-seat="1"]').click();
  await next(8);
  await card('7');
  await page.locator('.dog-pawn.can[aria-label*="noch 3 Felder"]').click();
  await target('5 ins Ziel');
  await target(/^2 vor/);
  await shot(page, 'lektion-8-fertig');
  await next(9);
  await card('Joker');
  await page.locator('.dog-ranks').getByRole('button', { name: '4', exact: true }).click();
  await shot(page, 'lektion-9-joker');
  await target(/ins Ziel/);
  await next(10);
  await card('4');
  await target(/ins Ziel/);
  await expect(page.getByText('Du gewinnst mit Werner!').first()).toBeVisible();
  await shot(page, 'lektion-ende');
  expect(await wide(page)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Zum richtigen Spiel' }).click();
  await expect(page.getByRole('dialog', { name: 'Neue Partie Dog' })).toBeVisible();
  expect(await table(page)).toBeNull();
});
