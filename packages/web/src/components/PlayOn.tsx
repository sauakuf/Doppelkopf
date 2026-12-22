import { useState } from 'react';
import { MORE_ROUNDS, type MoreVote } from '../more-rounds';

/**
 * Am Rundenende (Skat: Ende der Liste): noch ein paar Runden dranhängen. Allein geht es sofort weiter;
 * online erst, wenn alle verbundenen Menschen derselben Anzahl zugestimmt haben.
 */
export function PlayOn({
  players,
  me,
  more,
  rest = 0,
  compact = false,
  games,
  onMore,
}: {
  players: readonly { name: string; computer: boolean }[];
  me: number;
  more?: MoreVote;
  /** Spiele, bis eine angebrochene Runde voll ist (nach vorzeitigem Ende). */
  rest?: number;
  /** Wenig Platz (Feld am Tisch): ohne den Satz zum Punktestand. */
  compact?: boolean;
  /** Statt Runden einzelne Spiele zur Auswahl (Bauernskat). */
  games?: readonly number[];
  onMore: (rounds: number) => void;
}) {
  const [rounds, setRounds] = useState(games ? games[1]! : 4);
  const online = players.filter((p) => !p.computer).length > 1;
  const label = (n: number) => (games ? `${n} Spiele` : `${n} ${n === 1 ? 'Runde' : 'Runden'}`);
  const yes = !!more?.yes.includes(me);
  const others = (more?.yes ?? []).filter((p) => p !== me).map((p) => players[p]!.name);
  const waiting = players.flatMap((p, i) => (p.computer || i === me || more?.yes.includes(i) ? [] : [p.name]));
  if (more && yes)
    return (
      <div className="more">
        <p>
          Du möchtest noch {label(more.rounds)} weiterspielen.{waiting.length > 0 && ` Warte auf ${waiting.join(', ')}.`}
        </p>
        <button onClick={() => onMore(0)}>Doch nicht</button>
      </div>
    );
  return (
    <div className="more">
      {more && (
        <div className="row">
          <p>
            {others.join(', ')} {others.length === 1 ? 'möchte' : 'möchten'} noch {label(more.rounds)} weiterspielen.
          </p>
          <button className="primary" onClick={() => onMore(more.rounds)}>
            Mitspielen
          </button>
        </div>
      )}
      <div className="row">
        <label>
          Noch{' '}
          <select aria-label={games ? 'Weitere Spiele' : 'Weitere Runden'} value={rounds} onChange={(e) => setRounds(Number(e.target.value))}>
            {(games ?? MORE_ROUNDS).map((n) => (
              <option key={n} value={n}>
                {label(n)}
                {!games && ` (${n * players.length + rest} Spiele)`}
              </option>
            ))}
          </select>
        </label>
        <button onClick={() => onMore(rounds)}>Doch weiterspielen</button>
      </div>
      {(!compact || online) && (
        <p className="small">
          {!compact && 'Der Punktestand läuft weiter. '}
          {online && 'Es geht los, sobald alle am Tisch zustimmen.'}
        </p>
      )}
    </div>
  );
}
