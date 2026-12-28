/** Was die Statistik bei Dog zählt. Eine Partie ist ein Spiel und wird erst am Ende eingetragen. */
import { decimal, percent } from '../../format';
import { PartyStats, type StatColumn, count, share } from '../PartyStats';
import type { Away } from '../away';
import { type Party, type Tally, isPartial, partyKeys } from '../party-stats';
import { LEVEL_LABEL } from './DogSetup';
import { type DogState, GOALS, goalsOf, inGoal, partnerOf } from './engine';

/** Zähler je Spielerzahl (nur Buchstaben, siehe `cleanStats`), dazu jeweils mit `Team` und `Plus` für gewonnen. */
const SIZES: Record<number, readonly [key: string, label: string]> = { 2: ['zweit', 'Zu zweit'], 3: ['dritt', 'Zu dritt'], 4: ['viert', 'Zu viert'], 5: ['fuenft', 'Zu fünft'], 6: ['sechst', 'Zu sechst'] };

/** Partie aus Sicht von Platz `me`; bis zum Ende ohne Spiele, dann trägt sie noch nichts ein. */
export function dogParty(t: DogState & Away & { standIns?: number[]; place?: number[] }, me = 0): Party {
  const n = t.players.length;
  const done = t.phase === 'finished';
  const won = t.winners ?? [];
  const goal = t.pawns.map((ps) => ps.filter((p) => inGoal(p, n)).length);
  // Vertreten werden Teilnehmer, die Statistik kennt Plätze.
  const standIns = (t.standIns ?? []).map((p) => t.place?.[p] ?? p);
  const foes = (seat: number) => t.players.filter((_, i) => i !== seat && i !== partnerOf(t, seat));
  const bot = (p: DogState['players'][number]) => p.computer && !standIns.includes(t.players.indexOf(p));
  // Figuren im Ziel je Seite, mit Partner zusammen.
  const sides = goal.map((g, i) => g + (goal[partnerOf(t, i) ?? -1] ?? 0));
  const full = Math.max(...sides);
  // Verkürzt: Es mussten weniger als vier Figuren ins Ziel. Besondere Siege gibt es nur in ganzen Partien.
  const short = goalsOf(t) < GOALS;
  const tally = t.players.map((_, i): Tally => {
    const first = won.includes(i);
    const size = SIZES[n]![0] + (t.teams ? 'Team' : '');
    const mode = t.teams ? 'team' : 'allein';
    const c: Tally = { ...t.counts?.[i], spiele: 1, erster: first ? 1 : 0, geben: t.round, ziel: goal[i]!, [size]: 1, [`${size}Plus`]: first ? 1 : 0, [mode]: 1, [`${mode}Plus`]: first ? 1 : 0 };
    const against = foes(i);
    // Einsteiger ziehen zu schwach: Gegen sie gibt es besondere Siege geschenkt. Menschen zählen immer.
    if (against.some((p) => bot(p) && p.level === 'leicht')) c.leicht = 1;
    if (short) c.kurz = 1;
    else if (first) {
      if (!c.leicht && !count(c, 'heim')) c.unberuehrt = 1;
      if (!c.leicht && sides.some((g, k) => !won.includes(k) && g === full - 1)) c.haarscharf = 1;
      if (against.length > 1 && against.every((p) => bot(p) && p.level === 'schwer')) c.meister = 1;
    } else if (!sides[i]) c.leer = 1;
    return c;
  });
  const results = t.players.map((_, i) => (won.includes(i) ? 'gewonnen' : `${goal[i]} im Ziel`));
  return { id: t.counts && t.id, keys: partyKeys(t.players, me, standIns, (i) => t.players[i]!.level), games: done ? 1 : 0, results, done, tally, dog: true, partial: isPartial(t, t.place?.indexOf(me) ?? me) };
}

const COLUMNS: StatColumn[] = [
  { label: 'Partien', title: 'Beendete Partien', value: (t) => String(count(t, 'spiele')) },
  { label: 'Gewonnen', title: 'Partien gewonnen, mit Partner beide', value: (t) => `${count(t, 'erster')} (${percent(count(t, 'erster'), count(t, 'spiele'))})` },
  { label: 'Geschlagen', title: 'Gegnerische Figuren heimgeschickt', value: (t) => String(count(t, 'geschlagen')) },
  { label: 'Heim', title: 'Eigene Figuren, die heimgeschickt wurden', value: (t) => String(count(t, 'heim')) },
  { label: 'Mit einer 7', title: 'Meiste gegnerische Figuren mit einer einzigen 7', value: (t) => String(count(t, 'maxSieben')) },
  { label: 'Getauscht', title: 'Figuren mit der Tauschkarte getauscht', value: (t) => String(count(t, 'tausch')) },
  { label: 'Blockiert', title: 'Wie oft nichts ging, je Partie', value: (t) => decimal(count(t, 'blockiert') / count(t, 'spiele')) },
  { label: 'Ø Geben', title: 'So oft wurde je Partie gegeben', value: (t) => decimal(count(t, 'geben') / count(t, 'spiele')) },
];

/** Siege je Spielerzahl, mit und ohne Partner getrennt. */
function Sizes({ t }: { t: Tally }) {
  const rows = Object.values(SIZES).flatMap(([key, label]) => ([[key, label], [`${key}Team`, `${label} mit Partner`]] as const).filter(([k]) => count(t, k)));
  return (
    <>
      <h3 className="sub">Deine Siege je Spielerzahl</h3>
      <table className="skat-stats dog-sizes">
        <thead>
          <tr>
            <th>Am Tisch</th>
            <th className="num">Partien · gewonnen</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([key, label]) => (
            <tr key={key}>
              <td>{label}</td>
              <td className="num">{share(t, key, `${key}Plus`)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

export const DogStats = ({ onClose }: { onClose: () => void }) => (
  <PartyStats
    game="dog"
    title="Dog-Statistik"
    columns={COLUMNS}
    levels={LEVEL_LABEL}
    onClose={onClose}
    mine={(t) => <Sizes t={t} />}
    help={
      <>
        <b>Geschlagen:</b> gegnerische Figuren, die du heimgeschickt hast. <b>Heim:</b> eigene Figuren, die zurück in den Zwinger mussten. <b>Mit einer 7:</b> die meisten Gegner mit einer einzigen 7.{' '}
        <b>Blockiert:</b> wie oft je Partie nichts ging. Nur beendete Partien zählen.
      </>
    }
  />
);
