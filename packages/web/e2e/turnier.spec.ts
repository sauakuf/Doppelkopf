import { type Browser, type Page, expect, test } from '@playwright/test';
import { freshStart, playUntil } from './helpers';

const serverUrl = 'http://127.0.0.1:8799';

const shot = async (p: Page, name: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
};

const liga = async <T = Record<string, unknown>>(op: string, body: Record<string, unknown>): Promise<T> => (await fetch(`${serverUrl}/liga/${op}`, { method: 'POST', body: JSON.stringify(body) })).json() as Promise<T>;

interface Person {
  id: string;
  name: string;
  secret: string;
}

/** Seite mit angemeldetem Konto. Der Testserver ist für alle Läufe derselbe, Kontonamen sind dort eindeutig. */
async function player(browser: Browser, first: string, url = serverUrl) {
  const me = await liga<Person & Record<string, unknown>>('konto-neu', { name: `${first} ${test.info().project.name.slice(0, 1)}${Date.now().toString(36).slice(-5)}` });
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = test.info().project.use;
  const page = await (await browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch })).newPage();
  await freshStart(page, {}, { 'doppelkopf.account.v1': JSON.stringify({ ...me, server: serverUrl }) }, url);
  return { page, me };
}

const noOverflow = async (p: Page) => expect(await p.locator('.dialog').evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);

test('Turnier: anlegen, mit Link beitreten, Runde spielen, nächste Runde, Siegerbild', async ({ browser }) => {
  const { page: till, me } = await player(browser, 'Till');
  await till.getByLabel('Menü und Einstellungen').click();
  await till.getByRole('button', { name: 'Mit anderen spielen' }).click();
  await till.getByRole('button', { name: 'Turniere' }).click();
  await till.getByLabel('Name des Turniers').fill('Weihnachtsturnier');
  await till.getByRole('button', { name: 'Anlegen' }).click();
  const dlg = till.getByRole('dialog', { name: 'Weihnachtsturnier' });
  const code = (await dlg.getByLabel('Turniercode').textContent())!;
  await expect(dlg.getByRole('button', { name: 'Turnier starten' })).toBeDisabled();

  const { page: anna, me: annaMe } = await player(browser, 'Anna', `${serverUrl}/?turnier=${code}`);
  const annas = anna.getByRole('dialog', { name: 'Weihnachtsturnier' });
  await annas.getByRole('button', { name: 'Mitspielen' }).click();
  await expect(annas.getByRole('button', { name: 'Abmelden' })).toBeVisible();
  await expect(annas.getByRole('button', { name: 'Turnier starten' })).toHaveCount(0);

  // Zwei weitere, damit kein Computer am Tisch sitzt: Dessen Denkpausen würden den Test in die Länge ziehen.
  const more = await Promise.all(['Ben', 'Carla'].map((n) => player(browser, n, `${serverUrl}/?turnier=${code}`)));
  for (const { page } of more) await page.getByRole('button', { name: 'Mitspielen' }).click();
  // Die Seite fragt nur alle 5 Sekunden nach: so lange wie sonst die ganze Wartezeit.
  await expect(dlg.locator('.turnier-seeds li')).toHaveCount(4, { timeout: 15_000 });
  const all = [till, anna, ...more.map((m) => m.page)];

  // Setzliste umstellen, Regeln und Spiele je Runde anpassen.
  await dlg.getByRole('button', { name: `${annaMe.name} nach oben` }).click();
  await expect(dlg.locator('.turnier-seeds li').first()).toContainText(annaMe.name);
  await dlg.getByRole('combobox', { name: 'Runden' }).selectOption('2');
  await dlg.getByRole('button', { name: 'Regeln und Spiele je Runde' }).click();
  const editor = till.getByRole('dialog', { name: 'Doppelkopf im Turnier' });
  await shot(till, 'turnier-regeln');
  await expect(editor.getByRole('combobox', { name: 'Spiele je Runde' })).toBeVisible();
  await expect(editor.locator('.lobby')).toHaveCount(0);
  await editor.getByRole('combobox', { name: 'Spiele je Runde' }).selectOption('1');
  await editor.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(dlg.getByRole('combobox', { name: 'Runden' })).toContainText('2 (je 4 Spiele am Tisch)');
  await noOverflow(till);
  await shot(till, 'anmeldung');

  await dlg.getByRole('button', { name: 'Turnier starten' }).click();
  await dlg.getByRole('button', { name: 'An den Tisch' }).click();
  const lobby = till.getByRole('dialog', { name: 'Weihnachtsturnier, Tisch 1' });
  await expect(lobby.getByText(`${annaMe.name} fehlt noch`)).toBeVisible();
  await expect(lobby.getByRole('button', { name: 'Ohne die Fehlenden anfangen' })).toBeDisabled();
  await shot(till, 'warten');
  // Die anderen sehen den Start von selbst; sind alle am Tisch, geht es ohne weiteren Klick los.
  for (const p of all.slice(1)) await p.getByRole('button', { name: 'An den Tisch' }).click();
  for (const p of all) await p.getByRole('button', { name: 'Los geht’s' }).click();

  // Ein Spiel, dann hören alle auf: Die Runde ist an diesem Tisch zu Ende.
  const quit = (p: Page) => p.getByRole('button', { name: 'Ich möchte aufhören' });
  await Promise.all(all.map((p) => playUntil(p, () => p.getByRole('button', { name: 'Nächstes Spiel' }).isVisible())));
  await quit(till).click();
  for (const p of all.slice(1)) await p.getByRole('button', { name: 'Nächstes Spiel' }).click();
  for (const p of all) await p.getByRole('button', { name: 'Sofort beenden' }).click();
  await expect(till.locator('.again-bar')).toContainText('Runde 1 von 2');
  await expect(till.getByRole('button', { name: 'Doch weiterspielen' })).toHaveCount(0);
  await shot(till, 'runde-zu-ende');
  await till.locator('.again-bar').getByRole('button', { name: 'Zum Turnier' }).click();

  // Zweite Runde: Der Tisch steht schon bereit. Die Leitung beendet sie ohne Ergebnis.
  await expect(dlg.getByText('Runde 2 von 2, Finale')).toBeVisible();
  await expect(dlg.getByRole('button', { name: 'An den Tisch' })).toBeVisible();
  await dlg.getByText('Ein Tisch kommt nicht weiter?').click();
  await dlg.getByRole('button', { name: 'Tisch 1 ohne Ergebnis beenden' }).click();
  await dlg.getByRole('button', { name: 'Tisch beenden', exact: true }).click();
  await expect(dlg.locator('.turnier-winner')).toBeVisible();
  await expect(dlg.locator('.turnier-table tbody tr')).toHaveCount(4);
  await noOverflow(till);
  await shot(till, 'beendet');
  await dlg.getByRole('button', { name: 'Siegerbild' }).click();
  await expect(till.getByRole('img', { name: /das Turnier/ })).toBeVisible();
  await shot(till, 'siegerbild');
  await till.getByRole('button', { name: 'Zurück' }).click();
  await dlg.getByRole('button', { name: 'Alle Turniere' }).click();
  await expect(till.getByRole('dialog', { name: 'Turniere' }).getByText('beendet')).toBeVisible();
  expect(me.name).not.toBe(annaMe.name);
});

test('Turnier mit drei Tischen: eigener Tisch, Zuschauen, Zwischenstand', async ({ browser }) => {
  const { page: till, me } = await player(browser, 'Till');
  const names = ['Annegret', 'Ben', 'Carla', 'Dieter', 'Emma', 'Friedrich', 'Greta', 'Hannes', 'Ida', 'Jonas'];
  const id = String((await liga('turnier-neu', { secret: me.secret, name: 'Stadtmeisterschaft' })).id);
  for (const n of names) {
    const p = await liga('konto-neu', { name: `${n} ${test.info().project.name.slice(0, 1)}${Date.now().toString(36).slice(-5)}` });
    await liga('turnier-beitreten', { secret: p.secret, id });
  }
  await liga('turnier-start', { secret: me.secret, id });
  await till.goto(`${serverUrl}/?turnier=${id}`);
  const dlg = till.getByRole('dialog', { name: 'Stadtmeisterschaft' });
  await expect(dlg.locator('.turnier-tables > li')).toHaveCount(3);
  await expect(dlg.getByRole('button', { name: 'An den Tisch' })).toHaveCount(1);
  await noOverflow(till);
  await shot(till, 'laufend');
  await dlg.getByRole('button', { name: 'Tisch 2: Zuschauen' }).click();
  await expect(till.getByRole('dialog', { name: 'Stadtmeisterschaft, Tisch 2' })).toBeVisible();
  await till.getByRole('button', { name: 'Zum Turnier' }).click();
  await expect(dlg.locator('.turnier-table tbody tr')).toHaveCount(11);
});
