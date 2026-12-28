/** Was die Statistik bei „Stiche ansagen“ zählt. */
import { matchFinished, placesOf } from '@doppelkopf/stiche-engine';
import { decimal, percent } from '../../format';
import { awayGames } from '../away';
import { PartyStats, type StatColumn, count, share } from '../PartyStats';
import { type Party, type Tally, isPartial, partyKeys } from '../party-stats';
import { LEVEL_LABEL, points } from './StBoard';
import type { StTable } from './st-table';

export function stParty(t: StTable, me = 0): Party {
  const done = matchFinished(t);
  const places = placesOf(t.totals);
  const tally = t.players.map((_, p): Tally => {
    const c: Tally = { partien: 0, erster: 0, spiele: t.history.length, punkte: t.totals[p]!, genau: 0, hoch: 0, tief: 0, angesagt: 0, gemacht: 0, null: 0, nullGenau: 0 };
    if (done) Object.assign(c, { partien: 1, erster: places[p] === 1 ? 1 : 0, maxPartie: t.totals[p]! });
    for (const h of t.history) {
      const bid = h.bids[p]!;
      const won = h.won[p]!;
      c.angesagt! += bid;
      c.gemacht! += won;
      c[won === bid ? 'genau' : won > bid ? 'hoch' : 'tief']! += 1;
      if (bid === 0) {
        c.null! += 1;
        if (won === 0) c.nullGenau! += 1;
      }
    }
    return c;
  });
  let exact = 0;
  let run = 0;
  // Vertretene Spiele und Revanchen zählen nicht, unterbrechen die Folge aber auch nicht.
  const skipped = [...awayGames(t, me), ...(t.rematches ?? [])];
  for (const [no, h] of t.history.entries()) {
    if (skipped.includes(no)) continue;
    run = h.won[me] === h.bids[me] ? run + 1 : 0;
    exact = Math.max(exact, run);
  }
  return { id: t.id, keys: partyKeys(t.players, me, t.standIns, (i) => t.players[i]!.level), games: t.history.length, results: t.totals.map(points), done, tally, standing: t.totals, unit: 5, exact, partial: isPartial(t, me) };
}

const perGame = (f: string) => (t: Tally) => decimal(count(t, f) / count(t, 'spiele')).replace('-', '−');
const part = (f: string) => (t: Tally) => percent(count(t, f), count(t, 'spiele'));
const COLUMNS: StatColumn[] = [
  { label: 'Partien', title: 'Beendete Partien', value: (t) => String(count(t, 'partien')) },
  { label: 'Erster', title: 'Partien gewonnen', value: (t) => String(count(t, 'erster')) },
  { label: 'Spiele', value: (t) => String(count(t, 'spiele')) },
  { label: 'Genau', title: 'Ansage genau getroffen', value: part('genau') },
  { label: 'Zu viele', title: 'Mehr Stiche als angesagt', value: part('hoch') },
  { label: 'Zu wenige', title: 'Weniger Stiche als angesagt', value: part('tief') },
  { label: 'Ø angesagt', title: 'Angesagte Stiche je Spiel', value: perGame('angesagt') },
  { label: 'Ø gemacht', title: 'Gemachte Stiche je Spiel', value: perGame('gemacht') },
  { label: 'Null', title: 'Null Stiche angesagt, davon geschafft', value: (t) => share(t, 'null', 'nullGenau') },
  { label: 'Punkte', value: (t) => points(count(t, 'punkte')) },
  { label: 'Ø Punkte', title: 'Punkte je Spiel', value: perGame('punkte') },
  { label: 'Beste', title: 'Meiste Punkte in einer beendeten Partie', value: (t) => ('maxPartie' in t ? points(t.maxPartie!) : '–') },
];

export const StStats = ({ onClose }: { onClose: () => void }) => (
  <PartyStats
    game="stiche"
    title="Statistik Stiche ansagen"
    columns={COLUMNS}
    levels={LEVEL_LABEL}
    onClose={onClose}
    help={
      <>
        <b>Genau, zu viele, zu wenige:</b> wie oft die Ansage gepasst hat. <b>Null:</b> wie oft null Stiche angesagt, und wie viel davon geschafft. <b>Beste:</b> meiste Punkte in einer beendeten Partie.
      </>
    }
  />
);
