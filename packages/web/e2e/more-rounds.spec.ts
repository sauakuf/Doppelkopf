import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { fastBots, freshStart, playUntil } from './helpers';

/** Der Spielstand vom Rundenende, zurückgesetzt auf die Abrechnung des letzten Spiels. */
const LAST = (() => {
  const t = JSON.parse(readFileSync(new URL('./fixtures/evening.json', import.meta.url), 'utf8'));
  const s = t.session;
  const { seatPlayers, report } = s.games.pop();
  for (const p of s.penalties) s.totals[p.player] -= p.points;
  seatPlayers.forEach((p: number, seat: number) => (s.totals[p] -= report.result.scores[seat]));
  return JSON.stringify({ ...t, session: { ...s, totals: s.totals.map(Math.round), penalties: [], finished: false, dealsDone: 3, dealer: 3 } });
})();

test('Nach der letzten Runde: vier weitere, danach dieselbe Auswahl und die Siegerehrung', async ({ page }) => {
  await freshStart(page, { animate: true }, { 'doppelkopf.table.v1': LAST });
  const more = page.getByRole('button', { name: '4 weitere Runden' });
  const toEnd = page.getByRole('button', { name: 'Zur Siegerehrung' });
  const next = page.getByRole('button', { name: 'Nächste Runde' });
  await expect(toEnd).toBeVisible();
  await expect(next).toBeHidden();
  await expect(page.getByRole('button', { name: 'Ich möchte aufhören' })).toBeHidden();
  await more.click();
  await expect(page.getByText(/Runde 5 von 8/)).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Siegerehrung' })).toBeHidden();
  await expect(page.getByRole('dialog', { name: 'Endstand' })).toBeHidden();

  await fastBots(page);
  for (let i = 0; i < 12 && !(await more.isVisible()); i++) {
    await playUntil(page, async () => (await next.isVisible()) || (await more.isVisible()));
    if (await next.isVisible()) await next.click();
  }
  await expect(more).toBeVisible();
  await toEnd.click();
  await expect(page.getByRole('dialog', { name: 'Siegerehrung' })).toBeVisible();
});
