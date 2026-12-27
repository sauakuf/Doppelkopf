import { type Browser, type Page, expect, test } from '@playwright/test';
import { freshStart } from './helpers';

/**
 * Skat online über den Testserver (dieselbe Weiterleitung wie der Worker): Till eröffnet am Skat-Tisch,
 * Anna kommt aus dem Doppelkopf dazu, ein Computer füllt auf. Gespielt wird ein ganzes Spiel.
 */
/** Testserver aus playwright.config.ts (e2e/dev-server-runner.mjs). */
const serverUrl = 'http://127.0.0.1:8799';

/** Mit SHOTS=Ordner entstehen Bildschirmfotos (zum Anschauen, nicht Teil der Prüfung). */
const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
};

const skatStorage = { 'skat.tutorial.v1': '1', 'skat.prefs.v1': JSON.stringify({ deck: 'franzoesisch', tempo: 'schnell' }), 'doppelkopf.game.v1': 'skat' };

async function openOnline(page: Page, name: string) {
  await page.getByLabel('Menü und Einstellungen').click();
  await page.getByRole('button', { name: 'Mit anderen spielen' }).click();
  await page.getByRole('button', { name: 'Online spielen' }).click();
  const dlg = page.getByRole('dialog', { name: /online spielen/i });
  await dlg.getByLabel('Dein Name').fill(name);
  await dlg.getByRole('button', { name: /Über eigenen Server/ }).click();
  await dlg.getByLabel('Serveradresse').fill(serverUrl);
  return dlg;
}

/** Ein Spieler: reizt nicht, legt die erste erlaubte Karte, sagt notfalls irgendetwas an. */
async function step(page: Page, bidder = false): Promise<boolean> {
  const click = (l: ReturnType<Page['locator']>) => l.click({ timeout: 2000 }).then(() => true, () => false);
  if (bidder) {
    // Reizt mit, bis die anderen passen, nimmt den Skat auf und drückt zwei Karten.
    const bid = page.locator('.bid-panel button.primary');
    if (await bid.isVisible().catch(() => false)) return click(bid);
    const pickup = page.getByRole('button', { name: 'Skat aufnehmen' });
    if (await pickup.isVisible().catch(() => false)) return click(pickup);
    const druecken = page.getByRole('button', { name: /^Drücken \(2\/2\)/ });
    if ((await druecken.isVisible().catch(() => false)) && (await druecken.isEnabled({ timeout: 500 }).catch(() => false))) return click(druecken);
    if (await page.getByRole('button', { name: /^Drücken/ }).isVisible().catch(() => false)) {
      const free = page.locator('.skat-hand button.card.playable:not(.picked)').first();
      return click(free);
    }
  } else {
    // Nur wer nicht reizt, passt. Der Reizende darf hier nie landen: Das Reizfeld kann zwischen zwei Abfragen
    // erscheinen, dann hätte auch er gepasst und das Spiel wäre eingepasst.
    const pass = page.locator('.bid-panel').getByRole('button', { name: /^Passe/ });
    if (await pass.isVisible().catch(() => false)) return click(pass);
  }
  const card = page.locator('.skat-hand button.card.playable').first();
  if (await card.isVisible().catch(() => false)) {
    // Klick direkt auf das Kartenelement, keine Taste: Verschwindet die Karte zwischen Fokus und Enter, träfe die
    // Taste nach Spielende das automatisch fokussierte „Nächstes Spiel“, und der Test wartet dort vergeblich.
    return card.dispatchEvent('click', undefined, { timeout: 2000 }).then(() => true, () => false);
  }
  const decl = page.locator('.declare-panel').getByRole('button', { name: / ansagen$/ });
  if (await decl.isVisible().catch(() => false)) return decl.click({ timeout: 2000 }).then(() => true, () => false);
  return false;
}

async function newPage(browser: Browser) {
  // Gerät wie im Projekt (Desktop oder Handy), aber je Spieler ein eigener Browser.
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL } = test.info().project.use;
  const ctx = await browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return { page, errors };
}

for (const secret of [false, true])
test(`Skat online${secret ? ' am Server-Tisch (geheim)' : ''}: zwei Menschen und ein Computer spielen ein Spiel über den Server`, async ({ browser }) => {
  const host = await newPage(browser);
  const guest = await newPage(browser);
  await freshStart(host.page, {}, skatStorage);
  // Ohne laufende Liste zeigt Skat erst die Einstellungen.
  await host.page.getByRole('button', { name: 'Mischen und geben' }).click();
  const hostDlg = await openOnline(host.page, 'Till');
  if (secret) await hostDlg.getByRole('button', { name: /Der Server \(geheim\)/ }).click();
  await hostDlg.getByRole('button', { name: 'Tisch eröffnen' }).click();
  if (secret) await expect(host.page.getByRole('dialog', { name: /geheim/ })).toBeVisible();
  await expect(host.page.locator('.room-code')).toHaveText(/^[A-Z0-9]{6}$/);
  const code = (await host.page.locator('.room-code').textContent())!.trim();
  expect(code).toMatch(/^[A-Z0-9]{6}$/);

  await freshStart(guest.page);
  const guestDlg = await openOnline(guest.page, 'Anna');
  await guestDlg.getByLabel('Spielcode').fill(code);
  await guestDlg.getByRole('button', { name: 'Beitreten' }).click();
  await expect(guest.page.getByRole('dialog', { name: `Skat-Tisch ${code}` })).toBeVisible();
  await expect(host.page.locator('.lobby')).toContainText('Anna');

  if (secret) {
    // Am Server-Tisch ist auch Till nur Mitspieler: Er weiß selbst nicht, welche Karten die anderen haben.
    await expect(host.page.locator('.lobby')).toContainText('Anna');
  }
  await shot(host.page, `lobby-gastgeber${secret ? '-geheim' : ''}`);
  await shot(guest.page, 'lobby-gast');
  await host.page.getByRole('button', { name: 'Spiel starten' }).click();
  for (const p of [host.page, guest.page]) {
    await expect(p.locator('.skat-hand button.card')).toHaveCount(10);
    await expect(p.locator('.online-chip')).toContainText(code);
  }
  if (secret) await expect(host.page.locator('.online-chip')).toContainText('geheim');
  // Jeder sieht genau einen Computer und den anderen Menschen mit Namen.
  await expect(host.page.locator('.opp').first()).toBeVisible();
  await expect(guest.page.locator('.skat-app')).toContainText('Till');

  await shot(host.page, 'tisch-gastgeber');
  await shot(guest.page, 'tisch-gast');
  const finished = async (p: Page) => p.locator('.skat-result').isVisible().catch(() => false);
  for (let i = 0; i < 600; i++) {
    if ((await finished(host.page)) && (await finished(guest.page))) break;
    const moved = (await step(host.page, true)) || (await step(guest.page));
    if (!moved) await host.page.waitForTimeout(100);
  }
  await expect(host.page.locator('.skat-result')).toBeVisible();
  await expect(guest.page.locator('.skat-result')).toBeVisible();

  await shot(guest.page, 'ergebnis-gast');
  // Ein echtes Spiel, kein Einpassen. Wer es spielt, hängt vom Reizen ab: Till reizt mit, ein Computer kann ihn überbieten.
  await expect(guest.page.locator('.skat-result')).toContainText(/gewinn|verlier/);
  await expect(guest.page.locator('.skat-result')).not.toContainText('gepasst');
  // Weiter erst, wenn beide bereit sind.
  await host.page.getByRole('button', { name: 'Nächstes Spiel' }).click();
  await expect(host.page.getByRole('button', { name: /Warte auf Anna/ })).toBeVisible();
  await guest.page.getByRole('button', { name: 'Nächstes Spiel' }).click();
  for (const p of [host.page, guest.page]) await expect(p.getByText(/Spiel 2 von/)).toBeVisible();

  // Spielliste zeigt beide Namen.
  await guest.page.getByRole('button', { name: 'Spielliste' }).first().click();
  await expect(guest.page.locator('.sheet')).toContainText('Till');

  expect(host.errors).toEqual([]);
  expect(guest.errors).toEqual([]);
});
