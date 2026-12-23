import { useContext } from 'react';
import { type DailyGameId, type DailyState, dailyStates, nextDaily } from '../daily-store';
import { formatPoints } from '../points';
import { OpenDaily } from './DailyButton';

const stateText = (s: DailyState) => (s.points !== null ? `✓ ${formatPoints(s.points)}` : s.begun ? 'angefangen' : 'offen');

/**
 * Die Blätter des Tages aller Spiele mit dem eigenen Stand von heute; ein Tipp wechselt dorthin. Ist das Blatt von `game`
 * gespielt, steht das nächste offene als Vorschlag darüber.
 */
export function DailyNav({ game, day }: { game: DailyGameId; day: string }) {
  const open = useContext(OpenDaily);
  if (!open) return null;
  const states = dailyStates(day);
  const next = states.find((s) => s.id === game)!.points === null ? undefined : nextDaily(game, states);
  return (
    <section className="daily-nav" aria-label="Blätter des Tages">
      {next && (
        <button className="primary" onClick={() => open(next.id)}>
          Weiter mit {next.name}
        </button>
      )}
      {next === null && <p className="small">Du hast heute alle {states.length} Blätter gespielt.</p>}
      <div className="daily-games">
        {states.map((s) => (
          <button key={s.id} aria-current={s.id === game || undefined} disabled={s.id === game} onClick={() => open(s.id)}>
            <b>{s.name}</b>
            <span className="small">{stateText(s)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
