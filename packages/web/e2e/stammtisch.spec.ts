import { type Browser, type Page, expect, test } from '@playwright/test';
import { createAccount, freshStart } from './helpers';

const serverUrl = 'http://127.0.0.1:8799';

const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
};

async function newPage(browser: Browser, storage: Record<string, string> = {}) {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL } = test.info().project.use;
  const page = await (await browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL })).newPage();
  await freshStart(page, {}, { 'skat.prefs.v1': JSON.stringify({ tempo: 'schnell' }), ...storage }, serverUrl);
  return page;
}

const openTables = async (p: Page) => {
  await p.getByLabel('Menü und Einstellungen').click();
  await p.getByRole('button', { name: 'Mit anderen spielen' }).click();
  await p.getByRole('button', { name: 'Stammtische' }).click();
  return p.getByRole('dialog', { name: 'Stammtische' });
};

async function signUp(p: Page, name: string) {
  const dlg = await openTables(p);
  await dlg.getByLabel('Name für das Konto').fill(name);
  await createAccount(p);
  await expect(dlg.getByLabel('Name des Stammtischs')).toBeVisible();
  return dlg;
}

test('Stammtisch: anlegen, hineingehen, Hausregeln per Abstimmung, Runde, zurück in den Warteraum, Statistik', async ({ browser }) => {
  // Der Testserver ist für alle Läufe derselbe, Kontonamen sind dort eindeutig.
  const id = `${test.info().project.name.slice(0, 1)}${Date.now().toString(36).slice(-5)}`;
  const till = await newPage(browser);
  const anna = await newPage(browser, { 'doppelkopf.game.v1': 'maumau', 'maumau.rules.v1': '1' });
  let dlg = await signUp(till, `Till ${id}`);
  await dlg.getByLabel('Name des Stammtischs').fill('Donnerstagsrunde');
  await dlg.getByRole('button', { name: 'Anlegen' }).click();
  const code = (await dlg.locator('.stammtische code').textContent())!;
  await dlg.getByRole('button', { name: /Hineingehen/ }).click();
  const room = till.getByRole('dialog', { name: 'Donnerstagsrunde' });
  await expect(room.locator('.lobby li')).toHaveCount(1);

  // Anna tritt mit dem Code bei (sie hat gerade Mau-Mau offen) und sieht, dass Till schon da ist.
  await anna.getByRole('button', { name: 'Austeilen' }).click();
  dlg = await signUp(anna, `Anna ${id}`);
  await dlg.getByLabel('Code des Stammtischs').fill(code);
  await dlg.getByRole('button', { name: 'Beitreten' }).click();
  await expect(dlg.getByText('1 Person da')).toBeVisible();
  await shot(anna, 'uebersicht');
  await dlg.getByRole('button', { name: /Hineingehen/ }).click();
  const annaRoom = anna.getByRole('dialog', { name: 'Donnerstagsrunde' });
  await expect(room.locator('.lobby li')).toHaveCount(2);

  // Till schlägt Schwimmen vor, dann zu zweit mit nur einem Leben, Anna stimmt zu.
  await room.getByRole('combobox', { name: 'Anderes Spiel' }).selectOption('schwimmen');
  await room.getByRole('button', { name: 'Vorschlagen' }).click();
  await expect(annaRoom.getByText(`Vorschlag von Till ${id}`)).toBeVisible();
  await annaRoom.getByRole('button', { name: 'Dafür' }).click();
  await expect(room.locator('p b')).toHaveText('Schwimmen');
  await room.getByRole('button', { name: 'Einstellungen ändern' }).click();
  await expect(till.getByRole('dialog').getByLabel('Spieler am Tisch')).toBeVisible();
  await shot(till, 'hausregeln');
  await till.getByRole('dialog').getByLabel('Spieler am Tisch').selectOption('2');
  await till.getByRole('dialog').getByRole('combobox', { name: /^Leben/ }).selectOption('1');
  await till.getByRole('button', { name: 'Änderung vorschlagen' }).click();
  await expect(annaRoom.getByText(/2 am Tisch/)).toBeVisible();
  await shot(anna, 'abstimmung');
  await annaRoom.getByRole('button', { name: 'Dafür' }).click();
  await expect(room.getByText(/2 am Tisch .* eigene Hausregeln/)).toBeVisible();

  // Abstimmung abschalten: darüber wird selbst abgestimmt, danach gilt Annas Wechsel sofort.
  await room.getByRole('switch', { name: 'Änderungen ohne Abstimmung' }).click();
  await expect(annaRoom.getByText(/Künftig ohne Abstimmung/)).toBeVisible();
  await annaRoom.getByRole('button', { name: 'Dafür' }).click();
  await expect(room.getByRole('switch', { name: 'Änderungen ohne Abstimmung' })).toBeChecked();
  await room.getByRole('switch', { name: 'Änderungen ohne Abstimmung' }).scrollIntoViewIfNeeded();
  await shot(till, 'ohne-abstimmung');
  for (const [game, label] of [['skat', 'Skat'], ['schwimmen', 'Schwimmen']] as const) {
    await annaRoom.getByRole('combobox', { name: 'Anderes Spiel' }).selectOption(game);
    await annaRoom.getByRole('button', { name: 'Wechseln' }).click();
    // Auch bei Anna abwarten: Der neue Stand setzt ihre Auswahl zurück.
    for (const r of [room, annaRoom]) await expect(r.locator('p b')).toHaveText(label);
  }

  // Anna startet; Till ist auch dabei.
  await annaRoom.getByRole('button', { name: 'Spiel starten' }).click();
  for (const p of [till, anna]) await expect(p.locator('.online-chip')).toContainText(code);

  // Partie zu Ende spielen: schieben oder zumachen, bis einer übrig ist.
  const over = async () => till.locator('.again-bar').isVisible();
  for (let i = 0; i < 800 && !(await over()); i++) {
    for (const p of [till, anna]) {
      for (const name of ['Behalten', 'Klopfen', 'Schieben', 'Nächstes Spiel']) {
        const b = p.getByRole('button', { name, exact: true, disabled: false });
        if (await b.isVisible()) {
          await b.click({ timeout: 2000 }).catch(() => undefined);
          break;
        }
      }
    }
    await till.waitForTimeout(40);
  }
  await expect(till.locator('.again-bar')).toBeVisible();
  await shot(till, 'runde-zu-ende');
  await till.getByRole('button', { name: 'Zurück an den Stammtisch' }).click();
  await expect(room.locator('.lobby li')).toHaveCount(2);
  // Anna liest noch das Ergebnis und kommt nach.
  await expect(anna.getByText(/Die anderen sind schon zurück/)).toBeVisible();
  await anna.getByRole('button', { name: 'Zurück an den Stammtisch' }).click();
  await expect(annaRoom.getByRole('button', { name: 'Spiel starten' })).toBeEnabled();
  await shot(anna, 'warteraum');
  await annaRoom.getByRole('button', { name: 'Tagesrückblick' }).click();
  const day = anna.getByRole('dialog', { name: 'Tagesrückblick' });
  await expect(day.locator('.people li')).toHaveCount(2);
  await expect(day.getByText('Eine Partie: Schwimmen. 2 Personen haben mitgespielt.')).toBeVisible();
  // Nichts ragt seitlich heraus.
  expect(await day.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);
  await shot(anna, 'tagesrueckblick');
  await day.getByRole('button', { name: 'Schließen' }).click();
  await annaRoom.getByRole('button', { name: 'Bestenliste' }).click();
  const best = anna.getByRole('dialog', { name: 'Ewige Bestenliste' });
  await expect(best.locator('.rekorde > li').filter({ hasText: 'Meiste Partien' }).locator('ol li')).toHaveCount(2);
  expect(await best.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);
  await shot(anna, 'bestenliste');
  await best.getByRole('button', { name: 'Schließen' }).click();
  await annaRoom.getByRole('button', { name: 'Freunde einladen' }).click();
  const friends = anna.getByRole('dialog', { name: /Freunde/ });
  await expect(friends).toBeVisible();
  await shot(anna, 'freunde');
  await friends.getByRole('button', { name: /Schließen|Fertig/ }).click();
  await annaRoom.getByRole('button', { name: 'Verlassen' }).click();
  await expect(room.locator('.lobby li')).toHaveCount(1);

  dlg = await openTables(anna);
  await dlg.getByRole('button', { name: 'Statistik einblenden' }).click();
  await expect(dlg.locator('.stammtisch-stats tbody tr')).toHaveCount(2);
  await shot(anna, 'statistik');
  await dlg.getByRole('button', { name: 'Statistik ausblenden' }).click();
  await expect(dlg.locator('.stammtisch-stats')).toHaveCount(0);
  // Anna hat ihn nicht angelegt und darf ihn trotzdem umbenennen; der Code bleibt.
  await dlg.getByRole('button', { name: 'Umbenennen' }).click();
  await dlg.getByLabel('Neuer Name').fill('Freitagsrunde');
  await shot(anna, 'umbenennen');
  await dlg.getByRole('button', { name: 'Speichern' }).click();
  await expect(dlg.locator('.stammtisch-head b')).toHaveText('Freitagsrunde');
  await expect(dlg.getByLabel('Neuer Name')).toHaveCount(0);
  await expect(dlg.locator('.stammtische code')).toHaveText(code);
  // Aus der Übersicht: Escape führt dorthin zurück.
  await dlg.getByRole('button', { name: 'Tagesrückblick' }).click();
  await expect(day.locator('.people li')).toHaveCount(2);
  await anna.keyboard.press('Escape');
  await expect(day).toBeHidden();
  await dlg.getByRole('button', { name: 'Bestenliste' }).click();
  await expect(best.locator('.rekorde > li')).toHaveCount(4);
  await anna.keyboard.press('Escape');
  await expect(best).toBeHidden();
  await expect(dlg).toBeVisible();
});

test('Der Link zum Stammtisch gilt auch, wenn niemand da ist; ohne Konto ist man Gast', async ({ browser }) => {
  const id = `${test.info().project.name.slice(0, 1)}${Date.now().toString(36).slice(-5)}`;
  const till = await newPage(browser);
  const dlg = await signUp(till, `Tom ${id}`);
  await dlg.getByLabel('Name des Stammtischs').fill('Linkrunde');
  await dlg.getByRole('button', { name: 'Anlegen' }).click();
  const code = (await dlg.locator('.stammtische code').textContent())!;
  const guest = await newPage(browser);
  await guest.goto(`${serverUrl}/?tisch=${code}`);
  await guest.getByLabel('Dein Name').fill('Gerd');
  await guest.getByRole('button', { name: 'An den Tisch' }).click();
  const room = guest.getByRole('dialog', { name: 'Linkrunde' });
  await expect(room.getByText('Du bist als Gast hier.')).toBeVisible();
  await expect(room.getByRole('button', { name: 'Einstellungen ansehen' })).toBeVisible();
  await expect(room.getByRole('button', { name: 'Vorschlagen' })).toHaveCount(0);
  // Till schließt den Tisch: Der nächste Gast kommt mit dem Link nicht mehr herein, der Code hilft auch nicht.
  await dlg.getByRole('button', { name: /Hineingehen/ }).click();
  const tills = till.getByRole('dialog', { name: 'Linkrunde' });
  await tills.getByRole('switch', { name: 'Stammtisch geschlossen' }).click();
  await expect(tills.getByRole('switch', { name: 'Stammtisch geschlossen' })).toBeChecked();
  await tills.getByRole('switch', { name: 'Stammtisch geschlossen' }).scrollIntoViewIfNeeded();
  await shot(till, 'geschlossen');
  await expect(room.getByText(/geschlossen/).first()).toBeVisible();
  const late = await newPage(browser);
  await late.goto(`${serverUrl}/?tisch=${code}`);
  await late.getByLabel('Dein Name').fill('Paul');
  await late.getByRole('button', { name: 'An den Tisch' }).click();
  await expect(late.getByText(/Dieser Stammtisch ist geschlossen/)).toBeVisible();
  await shot(late, 'abgewiesen');
  const other = await newPage(browser);
  const d2 = await signUp(other, `Uwe ${id}`);
  await d2.getByLabel('Code des Stammtischs').fill(code);
  await d2.getByRole('button', { name: 'Beitreten' }).click();
  await expect(d2.getByText(/Dieser Stammtisch ist geschlossen/)).toBeVisible();
  await tills.getByRole('button', { name: 'Verlassen' }).click();
  // Allein gegen Computer starten geht auch.
  await room.getByRole('button', { name: 'Spiel starten' }).click();
  await expect(guest.locator('.online-chip')).toContainText(code);
});

test('Aussehen: Wappen, Farbe und Hintergrund sehen alle, Farbprofile und eigene Wahl bleiben', async ({ browser }) => {
  const id = `${test.info().project.name.slice(0, 1)}${Date.now().toString(36).slice(-5)}`;
  const page = (p: Page) => p.evaluate(() => ({ bg: getComputedStyle(document.body).backgroundColor + getComputedStyle(document.body).backgroundImage.slice(0, 60), solid: document.documentElement.style.getPropertyValue('--page-solid'), tone: document.documentElement.dataset.tone }));
  const till = await newPage(browser);
  const gerd = await newPage(browser, { 'doppelkopf.prefs.v1': JSON.stringify({ colorProfile: 'kontrast' }) });
  const own = await page(till);
  const black = await page(gerd);
  const dlg = await signUp(till, `Tina ${id}`);
  await dlg.getByLabel('Name des Stammtischs').fill('Fuchsbau');
  await dlg.getByRole('button', { name: 'Anlegen' }).click();
  const code = (await dlg.locator('.stammtische code').textContent())!;
  await dlg.getByRole('button', { name: 'Aussehen' }).click();
  const look = till.getByRole('dialog', { name: 'Aussehen' });
  await look.getByRole('button', { name: 'Fuchs', exact: true }).click();
  await look.getByRole('button', { name: 'Kupfer' }).click();
  await shot(till, 'aussehen');
  expect(await look.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);
  await look.getByRole('button', { name: 'Speichern' }).click();
  await expect(dlg.locator('.stammtisch-head .crest')).toBeVisible();
  await shot(till, 'aussehen-uebersicht');
  await dlg.getByRole('button', { name: /Hineingehen/ }).click();
  await gerd.goto(`${serverUrl}/?tisch=${code}`);
  await gerd.evaluate(() => localStorage.setItem('doppelkopf.prefs.v1', JSON.stringify({ colorProfile: 'kontrast' })));
  await gerd.reload();
  await gerd.getByLabel('Dein Name').fill('Gerd');
  await gerd.getByRole('button', { name: 'An den Tisch' }).click();
  const room = till.getByRole('dialog', { name: 'Fuchsbau' });
  const guest = gerd.getByRole('dialog', { name: 'Fuchsbau' });
  await expect(guest.locator('h2 .crest')).toBeVisible();
  await expect(guest.getByRole('button', { name: 'Aussehen' })).toHaveCount(0);
  expect(await page(till)).toEqual(own);

  await room.getByRole('button', { name: 'Aussehen' }).click();
  await look.getByRole('button', { name: 'Billardblau' }).click();
  await shot(till, 'aussehen-hintergrund');
  await look.getByRole('button', { name: 'Speichern' }).click();
  await expect.poll(async () => (await page(till)).solid).toBe('#1f5378');
  await shot(till, 'aussehen-warteraum');
  await room.getByRole('button', { name: 'Spiel starten' }).click();
  for (const p of [till, gerd]) await expect(p.locator('.online-chip .crest')).toBeVisible();
  expect(await page(till)).toMatchObject({ solid: '#1f5378', tone: 'dark' });
  // Hoher Kontrast bleibt schwarz.
  expect(await page(gerd)).toEqual(black);
  for (const p of [till, gerd]) await p.getByRole('button', { name: 'Los geht’s' }).click();
  await shot(till, 'aussehen-tisch');
  await shot(gerd, 'aussehen-tisch-kontrast');
  // In den Einstellungen abwählen: Der eigene Hintergrund ist wieder da.
  await till.getByLabel('Menü und Einstellungen').click();
  await till.getByRole('button', { name: 'Einstellungen', exact: true }).click();
  const settings = till.getByRole('dialog', { name: 'Einstellungen' });
  await settings.getByPlaceholder(/such/i).fill('Hintergrund');
  const box = settings.getByRole('checkbox', { name: /Am Stammtisch dessen Hintergrund/ });
  await box.scrollIntoViewIfNeeded();
  await expect(settings.getByText(/Gerade siehst du den Hintergrund des Stammtischs/)).toBeVisible();
  await shot(till, 'aussehen-einstellung');
  await box.click();
  await expect.poll(() => page(till)).toEqual(own);
});

test('Eigenes Regelset: speichern und am Stammtisch mit einem Tipp vorschlagen', async ({ browser }) => {
  const id = `${test.info().project.name.slice(0, 1)}${Date.now().toString(36).slice(-5)}`;
  const till = await newPage(browser);
  const anna = await newPage(browser);
  await till.getByLabel('Menü und Einstellungen').click();
  await till.getByRole('button', { name: 'Neues Spiel' }).click();
  const setup = till.getByRole('dialog', { name: 'Neues Spiel' });
  for (const [rule, name] of [['Bockrunden', 'Freitagsrunde'], ['Hochzeit', 'Bei Oma']] as const) {
    if (!(await setup.getByLabel(rule).first().isVisible())) await setup.getByText('Regeln anpassen').click();
    await setup.getByRole('checkbox', { name: new RegExp(`^${rule}`) }).click();
    await setup.getByRole('button', { name: 'Als eigene Regeln speichern' }).click();
    await setup.getByLabel('Name des Regelsets').fill(name);
    await till.keyboard.press('Enter');
    await expect(setup.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
  }
  await setup.getByRole('button', { name: 'Freitagsrunde', exact: true }).click();
  await expect(setup.getByRole('checkbox', { name: /^Hochzeit/ })).toBeChecked();
  await setup.getByRole('button', { name: 'Freitagsrunde', exact: true }).scrollIntoViewIfNeeded();
  expect(await setup.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);
  await shot(till, 'regelsets-neue-runde');
  await setup.getByRole('button', { name: 'Abbrechen' }).last().click();

  let dlg = await signUp(till, `Theo ${id}`);
  await dlg.getByLabel('Name des Stammtischs').fill('Regelrunde');
  await dlg.getByRole('button', { name: 'Anlegen' }).click();
  const code = (await dlg.locator('.stammtische code').textContent())!;
  await dlg.getByRole('button', { name: /Hineingehen/ }).click();
  dlg = await signUp(anna, `Alma ${id}`);
  await dlg.getByLabel('Code des Stammtischs').fill(code);
  await dlg.getByRole('button', { name: 'Beitreten' }).click();
  await dlg.getByRole('button', { name: /Hineingehen/ }).click();
  const room = till.getByRole('dialog', { name: 'Regelrunde' });
  const annaRoom = anna.getByRole('dialog', { name: 'Regelrunde' });
  await expect(room.locator('.lobby li')).toHaveCount(2);
  await shot(till, 'regelsets-stammtisch');
  await room.getByRole('button', { name: 'Freitagsrunde' }).click();
  await expect(annaRoom.getByText(/Hausregeln „Freitagsrunde“/)).toBeVisible();
  await expect(annaRoom.getByText(/^Bockrunden/)).toBeVisible();
  await shot(anna, 'regelsets-abstimmung');
  await annaRoom.getByRole('button', { name: 'Dafür' }).click();
  await expect(room.getByRole('button', { name: 'Freitagsrunde' })).toHaveAttribute('aria-pressed', 'true');
  await expect(annaRoom.getByText(/16 Runden .* Hausregeln „Freitagsrunde“/)).toBeVisible();
});

test('Mitglieder: per Abstimmung entfernen, wieder zulassen, übergeben und verlassen', async ({ browser }) => {
  const id = `${test.info().project.name.slice(0, 1)}${Date.now().toString(36).slice(-5)}`;
  const [till, anna, ben] = [await newPage(browser), await newPage(browser), await newPage(browser)];
  const t = await signUp(till, `Till ${id}`);
  await t.getByLabel('Name des Stammtischs').fill('Skatrunde');
  await t.getByRole('button', { name: 'Anlegen' }).click();
  const code = (await t.locator('.stammtische code').textContent())!;
  const a = await signUp(anna, `Anna ${id}`);
  const b = await signUp(ben, `Ben ${id}`);
  const join = async (d: typeof a) => {
    await d.getByLabel('Code des Stammtischs').fill(code);
    await d.getByRole('button', { name: 'Beitreten' }).click();
  };
  for (const d of [a, b]) {
    await join(d);
    await expect(d.locator('.stammtische > li')).toHaveCount(1);
  }

  await a.getByRole('button', { name: 'Mitglieder' }).click();
  await expect(a.getByText(`Der Stammtisch gehört Till ${id}.`)).toBeVisible();
  await expect(a.getByRole('button', { name: /übergeben/ })).toHaveCount(0);
  await a.getByRole('button', { name: `Ben ${id} entfernen` }).click();
  await shot(anna, 'entfernen-frage');
  await a.getByRole('button', { name: 'Für das Entfernen stimmen' }).click();
  await expect(a.getByText(/1 von 2 nötigen Stimmen/)).toBeVisible();

  // Till sieht in der Übersicht, dass seine Stimme fehlt.
  await t.getByRole('button', { name: 'Mitglieder (Abstimmung läuft)' }).click({ timeout: 15_000 });
  await expect(t.getByText(`Abstimmung: Ben ${id} entfernen?`)).toBeVisible();
  await t.locator('.stammtisch-members').scrollIntoViewIfNeeded();
  expect(await t.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);
  await shot(till, 'entfernen-abstimmung');
  await t.getByRole('button', { name: 'Dafür stimmen …' }).click();
  await t.getByRole('button', { name: 'Für das Entfernen stimmen' }).click();
  await expect(t.getByText(`Ben ${id} ist nicht mehr dabei.`)).toBeVisible();
  await expect(b.locator('.stammtische > li')).toHaveCount(0, { timeout: 15_000 });
  await join(b);
  await expect(b.getByText(/per Abstimmung entfernt/)).toBeVisible();
  await t.getByRole('button', { name: `Ben ${id} wieder zulassen` }).click();
  await expect(t.getByText(/kann mit dem Code wieder beitreten/)).toBeVisible();
  await join(b);
  await expect(b.locator('.stammtische > li')).toHaveCount(1);

  // Till übergibt an alle und geht.
  await t.getByRole('button', { name: 'Stammtisch übergeben …' }).click();
  await shot(till, 'uebergeben');
  await t.getByRole('button', { name: 'Übergeben', exact: true }).click();
  await expect(t.getByText('Der Stammtisch gehört allen Mitgliedern gemeinsam.')).toBeVisible();
  await t.getByRole('button', { name: 'Stammtisch verlassen …' }).click();
  await t.getByRole('button', { name: 'Verlassen', exact: true }).click();
  await expect(t.locator('.stammtische > li')).toHaveCount(0);
});
