import { type Browser, type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/** Freunde schauen am Online-Tisch nur zu: alle Karten offen oder nur die einer Person. */
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}-${test.info().project.name}.png` });
};

async function open(browser: Browser, name: string, storage: Record<string, string> = {}) {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL } = test.info().project.use;
  const page = await (await browser.newContext({ viewport, userAgent, deviceScaleFactor: process.env.SHOTS ? 2 : deviceScaleFactor, isMobile, hasTouch, baseURL })).newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await freshStart(page, {}, storage);
  // Ohne laufende Liste zeigt Skat erst die Einstellungen.
  if (storage['doppelkopf.game.v1'] === 'skat') await page.getByRole('button', { name: 'Mischen und geben' }).click();
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Mit anderen spielen' }).click();
  await page.getByRole('button', { name: 'Online spielen' }).click();
  const dlg = page.getByRole('dialog', { name: /online spielen/i });
  await dlg.getByLabel('Dein Name').fill(name);
  await dlg.getByRole('button', { name: /Über eigenen Server/ }).click();
  await dlg.getByLabel('Serveradresse').fill('http://127.0.0.1:8799');
  return { page, dlg, errors };
}

for (const secret of [false, true])
  test(`zuschauen${secret ? ' am Server-Tisch' : ''}: alle Karten, eine Person, ausschalten`, async ({ browser }) => {
    const [till, anna, ben] = await Promise.all(['Till', 'Anna', 'Ben'].map((n) => open(browser, n)));
    if (secret) await till!.dlg.getByRole('button', { name: /Der Server \(geheim\)/ }).click();
    await till!.dlg.getByRole('button', { name: 'Tisch eröffnen' }).click();
    await expect(till!.page.locator('.room-code')).toHaveText(/^[A-Z0-9]{6}$/);
    const code = (await till!.page.locator('.room-code').textContent())!.trim();
    await anna!.dlg.getByLabel('Spielcode').fill(code);
    await anna!.dlg.getByRole('button', { name: 'Beitreten' }).click();
    await expect(till!.page.locator('.lobby')).toContainText('Anna');
    await expect(till!.page.getByLabel('Freunde dürfen zuschauen')).toBeChecked();
    await till!.page.getByRole('button', { name: 'Spiel starten' }).click();
    for (const p of [till!, anna!]) await p.page.getByRole('button', { name: 'Los geht’s' }).click();

    // Ben kommt erst dazu, als das Spiel schon läuft.
    await ben!.dlg.getByLabel('Spielcode').fill(code);
    await shot(ben!.page, 'einstieg');
    await ben!.dlg.getByRole('button', { name: 'Zuschauen' }).click();
    const b = ben!.page;
    await expect(b.locator('.me.watching')).toContainText('Du schaust zu.');
    await expect(b.locator('.openhand')).toHaveCount(4);
    await expect(b.getByRole('button', { name: 'Senden' })).toHaveCount(0);
    for (const p of [till!, anna!]) await expect(p.page.locator('.watchers')).toContainText('Schaut zu: Ben (alle Karten)');
    expect(await b.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await shot(b, `alle${secret ? '-geheim' : ''}`);

    await b.getByLabel('Karten zeigen').selectOption({ label: 'nur von Anna' });
    await expect(b.locator('.openhand')).toHaveCount(1);
    await expect(b.locator('.me.watching .seatinfo')).toContainText('Anna');
    await expect(b.locator('.me.watching .openhand')).toHaveAccessibleName('Karten von Anna');
    await expect(anna!.page.locator('.watchers')).toContainText('Ben (deine Karten)');
    await expect(till!.page.locator('.watchers')).toContainText('Ben (Karten von Anna)');
    const own = await anna!.page.locator('button.card').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')!.split(' (')[0]!.split(',')[0]!).sort());
    const seen = await b.locator('.me.watching .openhand img').evaluateAll((els) => els.map((e) => e.getAttribute('alt')!).sort());
    expect(seen).toEqual(own);
    await shot(b, `eine${secret ? '-geheim' : ''}`);
    await shot(anna!.page, `mitspieler${secret ? '-geheim' : ''}`);

    // Neu verbinden: Die Auswahl bleibt.
    await b.context().setOffline(true);
    await b.context().setOffline(false);
    await expect(b.locator('.openhand')).toHaveCount(1);

    await till!.page.getByLabel('Menü und Einstellungen').click();
    await till!.page.getByRole('button', { name: 'Zuschauer nicht mehr erlauben' }).click();
    await expect(b.getByRole('dialog', { name: 'Online-Spiel beendet' })).toContainText('keine Zuschauer');
    await expect(till!.page.locator('.watchers')).toHaveCount(0);
    for (const p of [till!, anna!, ben!]) expect(p.errors).toEqual([]);
  });

const SKAT = { 'skat.tutorial.v1': '1', 'skat.prefs.v1': JSON.stringify({ deck: 'franzoesisch', tempo: 'schnell' }), 'doppelkopf.game.v1': 'skat' };

for (const secret of [false, true])
  test(`zuschauen bei Skat${secret ? ' am Server-Tisch' : ''}: alle Karten, eine Person, ausschalten`, async ({ browser }) => {
    // Ben kommt aus dem Doppelkopf: Der Code führt trotzdem an den Skat-Tisch.
    const [till, anna, ben] = await Promise.all([open(browser, 'Till', SKAT), open(browser, 'Anna', SKAT), open(browser, 'Ben')]);
    if (secret) await till.dlg.getByRole('button', { name: /Der Server \(geheim\)/ }).click();
    await till.dlg.getByRole('button', { name: 'Tisch eröffnen' }).click();
    await expect(till.page.locator('.room-code')).toHaveText(/^[A-Z0-9]{6}$/);
    const code = (await till.page.locator('.room-code').textContent())!.trim();
    await anna.dlg.getByLabel('Spielcode').fill(code);
    await anna.dlg.getByRole('button', { name: 'Beitreten' }).click();
    await expect(till.page.locator('.lobby')).toContainText('Anna');
    await expect(till.page.getByLabel('Freunde dürfen zuschauen')).toBeChecked();
    await till.page.getByRole('button', { name: 'Spiel starten' }).click();
    await expect(anna.page.locator('.skat-hand button.card')).toHaveCount(10);

    await ben.dlg.getByLabel('Spielcode').fill(code);
    await ben.dlg.getByRole('button', { name: 'Zuschauen' }).click();
    const b = ben.page;
    const hands = b.getByRole('group', { name: /^Karten von / });
    await expect(b.locator('.me.watching')).toContainText('Du schaust zu.');
    await expect(hands).toHaveCount(3);
    for (const p of [till, anna]) await expect(p.page.locator('.watchers')).toContainText('Schaut zu: Ben (alle Karten)');
    expect(await b.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await shot(b, `skat-alle${secret ? '-geheim' : ''}`);

    await b.getByLabel('Karten zeigen').selectOption({ label: 'nur von Anna' });
    await expect(hands).toHaveCount(1);
    await expect(b.locator('.me.watching .openhand')).toHaveAccessibleName('Karten von Anna');
    await expect(anna.page.locator('.watchers')).toContainText('Ben (deine Karten)');
    const labels = (p: Page, sel: string) => p.locator(sel).evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')!.split(',')[0]!).sort());
    expect(await labels(b, '.me.watching .openhand [role=img]')).toEqual(await labels(anna.page, '.skat-hand button.card'));
    await shot(b, `skat-eine${secret ? '-geheim' : ''}`);
    await shot(anna.page, `skat-mitspieler${secret ? '-geheim' : ''}`);

    // Neu verbinden: Die Auswahl bleibt.
    await b.context().setOffline(true);
    await b.context().setOffline(false);
    await expect(hands).toHaveCount(1);

    await till.page.getByLabel('Menü und Einstellungen').click();
    await till.page.getByRole('button', { name: 'Zuschauer nicht mehr erlauben' }).click();
    await expect(b.getByRole('dialog', { name: 'Online-Spiel beendet' })).toContainText('keine Zuschauer');
    for (const p of [till, anna, ben]) expect(p.errors).toEqual([]);
  });

for (const cardSize of ['', 'sehrgross'])
  test(`zuschauen bei Skat zu fünft${cardSize ? `, Karten ${cardSize}` : ''}: Auswahl und Hände überdecken sich nicht`, async ({ browser }) => {
    const [till, ben] = await Promise.all([open(browser, 'Till', SKAT), open(browser, 'Ben', cardSize ? { 'skat.prefs.v1': JSON.stringify({ cardSize }) } : {})]);
    await till.dlg.getByRole('button', { name: /Der Server \(geheim\)/ }).click();
    await till.dlg.getByRole('button', { name: 'Tisch eröffnen' }).click();
    await expect(till.page.locator('.room-code')).toHaveText(/^[A-Z0-9]{6}$/);
    const code = (await till.page.locator('.room-code').textContent())!.trim();
    await till.page.getByRole('button', { name: /Zu fünft, alle spielen/ }).click();
    await till.page.getByRole('button', { name: 'Spiel starten' }).click();
    await ben.dlg.getByLabel('Spielcode').fill(code);
    await ben.dlg.getByRole('button', { name: 'Zuschauen' }).click();
    await expect(ben.page.getByRole('group', { name: /^Karten von / })).toHaveCount(5);
    await shot(ben.page, `skat-fuenf${cardSize}`);
    const [hands, me] = await ben.page.evaluate(() => [Math.max(...[...document.querySelectorAll('.opp')].map((e) => e.getBoundingClientRect().bottom)), document.querySelector('.me')!.getBoundingClientRect().top]);
    expect(hands).toBeLessThanOrEqual(me!);
    expect(await ben.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
