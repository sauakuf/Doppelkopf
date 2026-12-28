/** Was die Statistik bei Schafkopf zählt. */
import { decimal, signed } from '../../format';
import type { Away } from '../away';
import { PartyStats, type StatColumn, count, share } from '../PartyStats';
import { type Party, type Tally, isPartial, partyKeys } from '../party-stats';
import { LEVEL_LABEL } from './labels';
import type { SchafkopfTable } from './table';

export function schafkopfParty(t: SchafkopfTable & Away & { standIns?: number[] }, me = 0): Party {
  const { players, games, totals, finished } = t.session;
  const best = Math.max(...totals);
  const played = games.filter((g) => g.type !== 'eingepasst');
  const tally = players.map((_, p): Tally => {
    const c: Tally = { runden: finished ? 1 : 0, erster: finished && totals[p] === best ? 1 : 0, spiele: played.length, punkte: totals[p]! };
    const add = (f: string, won: boolean) => {
      c[f] = count(c, f) + 1;
      if (won) c[`${f}Plus`] = count(c, `${f}Plus`) + 1;
    };
    for (const g of played) {
      if (g.type === 'ramsch') add('ramsch', g.scores[p]! >= 0);
      else if (g.declarer === p) {
        add('spielt', g.won);
        add(g.contract!.type, g.won);
        if (g.contract!.type !== 'ruf' && g.contract!.tout) add('tout', g.won);
      } else if (g.partner === p) add('partner', g.won);
      else add('gegen', !g.won);
    }
    return c;
  });
  return { id: t.id, keys: partyKeys(players, me, t.standIns ?? [], (i) => t.levels[i - 1] ?? 'mittel'), games: games.length, results: totals.map((n) => signed(n)), done: finished, tally, standing: totals, unit: 10, partial: isPartial(t, me) };
}

const COLUMNS: StatColumn[] = [
  { label: 'Runden', title: 'Beendete Runden', value: (t) => String(count(t, 'runden')) },
  { label: 'Erster', title: 'Runden als Erster beendet', value: (t) => String(count(t, 'erster')) },
  { label: 'Spiele', value: (t) => String(count(t, 'spiele')) },
  { label: 'Punkte', value: (t) => signed(count(t, 'punkte')) },
  { label: 'Ø', title: 'Punkte je Spiel', value: (t) => (count(t, 'spiele') ? signed(count(t, 'punkte') / count(t, 'spiele'), decimal) : '–') },
  { label: 'Ansager', title: 'Selbst angesagte Spiele, davon gewonnen', value: (t) => share(t, 'spielt', 'spieltPlus') },
  { label: 'Ruf', title: 'Rufspiele, davon gewonnen', value: (t) => share(t, 'ruf', 'rufPlus') },
  { label: 'Wenz', title: 'Wenz, davon gewonnen', value: (t) => share(t, 'wenz', 'wenzPlus') },
  { label: 'Geier', title: 'Geier, davon gewonnen', value: (t) => share(t, 'geier', 'geierPlus') },
  { label: 'Solo', title: 'Farbsoli, davon gewonnen', value: (t) => share(t, 'solo', 'soloPlus') },
  { label: 'Tout', title: 'Wenz, Geier oder Solo als Tout, davon gewonnen', value: (t) => share(t, 'tout', 'toutPlus') },
  { label: 'Partner', title: 'Als gerufener Partner, davon gewonnen', value: (t) => share(t, 'partner', 'partnerPlus') },
  { label: 'Gegner', title: 'Gegen den Ansager, davon gewonnen', value: (t) => share(t, 'gegen', 'gegenPlus') },
  { label: 'Ramsch', title: 'Ramsch, davon ohne Minuspunkte', value: (t) => share(t, 'ramsch', 'ramschPlus') },
];

export const SchafkopfStats = ({ onClose }: { onClose: () => void }) => (
  <PartyStats
    game="schafkopf"
    title="Schafkopf-Statistik"
    columns={COLUMNS}
    levels={LEVEL_LABEL}
    onClose={onClose}
    help={
      <>
        Ab „Ansager“ steht, wie oft es vorkam und wie viel davon gewonnen wurde. <b>Ansager:</b> selbst angesagte Spiele. <b>Partner:</b> als Gerufener. <b>Gegner:</b> gegen den Ansager. <b>Ramsch:</b> ohne
        Minuspunkte. Spiele, bei denen alle passen, zählen nicht.
      </>
    }
  />
);
