/** Was die Statistik bei Schwimmen zählt. */
import { decimal, percent } from '../../format';
import type { Away } from '../away';
import { PartyStats, type StatColumn, count, share } from '../PartyStats';
import { type Party, type Tally, isPartial, partyKeys } from '../party-stats';
import { type Match, isAlive } from './engine';
import { LEVEL_LABEL } from './SchwimmenSetup';
import { places } from './table';

export function schwimmenParty(m: Match & Away & { standIns?: number[] }, me = 0): Party {
  const done = m.winner !== null;
  const place = places(m);
  const games = m.round.phase === 'finished' ? m.no : m.no - 1;
  // Wer ausgeschieden ist, hat seinen Platz schon, auch wenn die anderen noch spielen.
  const tally = m.players.map((_, p): Tally => ({ ...m.counts?.[p], ...(place[p] ? { partien: 1, erster: place[p] === 1 ? 1 : 0, plaetze: place[p]! } : {}) }));
  const results = m.players.map((p, i) => (place[i] ? `Platz ${place[i]}` : isAlive(p) ? `${p.lives} Leben` : ''));
  return { id: m.counts && m.id, keys: partyKeys(m.players, me, m.standIns ?? [], (i) => m.players[i]!.level), games, results, done, tally, standing: m.players.map((p) => (isAlive(p) ? p.lives : -1)), partial: isPartial(m, me) };
}

const COLUMNS: StatColumn[] = [
  { label: 'Partien', title: 'Partien mit feststehendem Platz', value: (t) => String(count(t, 'partien')) },
  { label: 'Gewonnen', title: 'Partien gewonnen', value: (t) => (count(t, 'partien') ? `${count(t, 'erster')} (${percent(count(t, 'erster'), count(t, 'partien'))})` : '–') },
  { label: 'Ø Platz', value: (t) => (count(t, 'partien') ? decimal(count(t, 'plaetze') / count(t, 'partien')) : '–') },
  { label: 'Spiele', value: (t) => String(count(t, 'spiele')) },
  { label: 'Verloren', title: 'Spiele, die ein Leben gekostet haben', value: (t) => `${count(t, 'verloren')} (${percent(count(t, 'verloren'), count(t, 'spiele'))})` },
  { label: 'Ø Punkte', title: 'Punkte am Ende eines Spiels', value: (t) => (count(t, 'spiele') ? decimal(count(t, 'punkte') / count(t, 'spiele')) : '–') },
  { label: 'Geklopft', title: 'Selbst geklopft, davon kein Leben verloren', value: (t) => share(t, 'geklopft', 'geklopftPlus') },
  { label: '31', title: '31 erreicht', value: (t) => String(count(t, 'einunddreissig')) },
  { label: 'Feuer', title: 'Drei Asse', value: (t) => String(count(t, 'feuer')) },
];

export const SchwimmenStats = ({ onClose }: { onClose: () => void }) => (
  <PartyStats
    game="schwimmen"
    title="Schwimmen-Statistik"
    columns={COLUMNS}
    levels={LEVEL_LABEL}
    onClose={onClose}
    help={
      <>
        <b>Verloren:</b> Spiele, die ein Leben gekostet haben. <b>Geklopft:</b> wie oft selbst geklopft, und wie oft das ohne Verlust ausging. <b>31</b> und <b>Feuer:</b> wie oft damit ein Spiel beendet.
      </>
    }
  />
);
