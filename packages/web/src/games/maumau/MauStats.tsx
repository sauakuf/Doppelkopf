/** Was die Statistik bei Mau-Mau zählt. */
import { decimal, percent } from '../../format';
import { PartyStats, type StatColumn, count } from '../PartyStats';
import { type Party, type Tally, isPartial, partyKeys } from '../party-stats';
import { MAU_LEVEL_LABEL } from './MauSetup';
import { type MauTable, mauFinished, mauLeaders } from './mau-table';

export function mauParty(t: MauTable, me = 0): Party {
  const done = mauFinished(t);
  const lead = done ? mauLeaders(t) : [];
  const tally = t.players.map((_, p): Tally => {
    const c: Tally = { partien: done ? 1 : 0, erster: lead.includes(p) ? 1 : 0, spiele: t.history.length, siege: t.wins[p]!, minus: t.totals[p]!, maxMinus: Math.max(0, ...t.history.map((h) => h.points[p]!)) };
    // Spiele, die vor dem Update gegeben wurden, haben diese Zähler nicht.
    for (const h of t.history)
      if (h.drawn && h.forgot) {
        c.gezaehlt = count(c, 'gezaehlt') + 1;
        c.gezogen = count(c, 'gezogen') + h.drawn[p]!;
        c.vergessen = count(c, 'vergessen') + h.forgot[p]!;
      }
    return c;
  });
  return { id: t.id, keys: partyKeys(t.players, me, t.standIns, (i) => t.levels[i] ?? 'mittel'), games: t.history.length, results: t.totals.map((n) => String(n)), done, tally, standing: t.totals.map((n) => -n), unit: 10, partial: isPartial(t, me) };
}

const COLUMNS: StatColumn[] = [
  { label: 'Partien', title: 'Beendete Partien', value: (t) => String(count(t, 'partien')) },
  { label: 'Erster', title: 'Partien gewonnen', value: (t) => String(count(t, 'erster')) },
  { label: 'Spiele', value: (t) => String(count(t, 'spiele')) },
  { label: 'Siege', title: 'Gewonnene Spiele', value: (t) => `${count(t, 'siege')} (${percent(count(t, 'siege'), count(t, 'spiele'))})` },
  { label: 'Minuspunkte', value: (t) => String(count(t, 'minus')) },
  { label: 'Ø', title: 'Minuspunkte je Spiel', value: (t) => decimal(count(t, 'minus') / count(t, 'spiele')) },
  { label: 'Teuerstes', title: 'Meiste Minuspunkte in einem Spiel', value: (t) => String(count(t, 'maxMinus')) },
  { label: 'Gezogen', title: 'Gezogene Karten je Spiel', value: (t) => (count(t, 'gezaehlt') ? decimal(count(t, 'gezogen') / count(t, 'gezaehlt')) : '–') },
  { label: 'Mau vergessen', value: (t) => String(count(t, 'vergessen')) },
];

export const MauStats = ({ onClose }: { onClose: () => void }) => (
  <PartyStats
    game="maumau"
    title="Mau-Mau-Statistik"
    columns={COLUMNS}
    levels={MAU_LEVEL_LABEL}
    onClose={onClose}
    help={
      <>
        <b>Ø:</b> Minuspunkte je Spiel. <b>Teuerstes:</b> die meisten Minuspunkte in einem Spiel. <b>Gezogen:</b> Karten je Spiel, mit Strafkarten. Partien ohne Ende zählen bei den Spielen mit, nicht bei
        den Partien.
      </>
    }
  />
);
