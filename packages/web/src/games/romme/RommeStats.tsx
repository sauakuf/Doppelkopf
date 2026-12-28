/** Was die Statistik bei Rommé zählt. */
import { decimal, percent } from '../../format';
import { PartyStats, type StatColumn, count } from '../PartyStats';
import { type Party, type Tally, isPartial, partyKeys } from '../party-stats';
import { ROMME_LEVEL_LABEL } from './RommeSetup';
import { type RommeTable, rommeFinished, rommeLeaders } from './romme-table';

export function rommeParty(t: RommeTable, me = 0): Party {
  const done = rommeFinished(t);
  const lead = done ? rommeLeaders(t) : [];
  const tally = t.players.map(
    (_, p): Tally => ({
      partien: done ? 1 : 0,
      erster: lead.includes(p) ? 1 : 0,
      spiele: t.history.length,
      siege: t.wins[p]!,
      hand: t.history.filter((h) => h.hand && h.winner === p).length,
      minus: t.totals[p]!,
      maxMinus: Math.max(0, ...t.history.map((h) => h.points[p]!)),
    }),
  );
  return { id: t.id, keys: partyKeys(t.players, me, t.standIns, (i) => t.levels[i] ?? 'mittel'), games: t.history.length, results: t.totals.map(String), done, tally, standing: t.totals.map((n) => -n), unit: 10, partial: isPartial(t, me) };
}

const COLUMNS: StatColumn[] = [
  { label: 'Partien', title: 'Beendete Partien', value: (t) => String(count(t, 'partien')) },
  { label: 'Erster', title: 'Partien gewonnen', value: (t) => String(count(t, 'erster')) },
  { label: 'Spiele', value: (t) => String(count(t, 'spiele')) },
  { label: 'Siege', title: 'Gewonnene Spiele', value: (t) => `${count(t, 'siege')} (${percent(count(t, 'siege'), count(t, 'spiele'))})` },
  { label: 'In einem Zug', title: 'Siege, bei denen alles in einem Zug ausgelegt wurde', value: (t) => String(count(t, 'hand')) },
  { label: 'Minuspunkte', value: (t) => String(count(t, 'minus')) },
  { label: 'Ø', title: 'Minuspunkte je Spiel', value: (t) => decimal(count(t, 'minus') / count(t, 'spiele')) },
  { label: 'Teuerstes', title: 'Meiste Minuspunkte in einem Spiel', value: (t) => String(count(t, 'maxMinus')) },
];

export const RommeStats = ({ onClose }: { onClose: () => void }) => (
  <PartyStats
    game="romme"
    title="Rommé-Statistik"
    columns={COLUMNS}
    levels={ROMME_LEVEL_LABEL}
    onClose={onClose}
    help={
      <>
        <b>In einem Zug:</b> Siege, bei denen alle Karten auf einmal ausgelegt wurden. <b>Ø:</b> Minuspunkte je Spiel. <b>Teuerstes:</b> die meisten Minuspunkte in einem Spiel. Partien ohne Ende zählen bei den Spielen mit,
        nicht bei den Partien.
      </>
    }
  />
);
