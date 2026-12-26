/** Tagesrückblick am Stammtisch: alle Runden eines Tages, egal welches Spiel, mit allen, die mitgespielt haben. */
import { useEffect, useMemo, useState } from 'react';
import { type Account, liga } from '../account';
import { decimal } from '../format';
import { hasPoints, tableGameName } from '../net/stammtisch';
import { formatPoints } from '../points';
import { type Day, type DayRound, clockLabel, dayLabel, dealUnit, gamesText, groupDays, reviewDay } from '../stammtisch-day';
import { Dialog } from './Dialog';
import { Select } from './Field';
import { LineChart, SeriesKey, seriesStyle } from './LineChart';

export function StammtischDay({ account, group, name, onClose }: { account: Account; group: string; name: string; onClose: () => void }) {
  const [days, setDays] = useState<Day[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    liga<{ rounds: DayRound[]; more: boolean }>(account.server, 'stammtisch-runden', { secret: account.secret, group }).then(
      (r) => {
        const all = groupDays(r.rounds);
        // Vom ältesten Tag können Runden fehlen, wenn der Server nicht alle geschickt hat.
        setDays(r.more && all.length > 1 ? all.slice(0, -1) : all);
      },
      (e: Error) => setError(e.message),
    );
  }, [account, group]);
  return (
    <Dialog title="Tagesrückblick" wide onClose={onClose}>
      <p className="small">{name}</p>
      {error ? <p className="small share-error">{error}</p> : !days ? <p className="small">Lade die Partien …</p> : <DayView days={days} me={account.id} />}
      <div className="row end">
        <button className="primary" onClick={onClose}>
          Schließen
        </button>
      </div>
    </Dialog>
  );
}

export function DayView({ days, me }: { days: readonly Day[]; me: string }) {
  const [picked, setPicked] = useState<string | null>(null);
  const day = days.find((d) => d.day === picked) ?? days[0];
  const review = useMemo(() => day && reviewDay(day.rounds), [day]);
  if (!day || !review) return <p>Hier wurde noch keine Partie zu Ende gespielt.</p>;
  const { players, lines, lead } = review;
  const nameOf = (p: { id: string; name: string }) => (p.id === me ? 'Du' : p.name);
  const total = day.rounds.length;
  return (
    <div className="stats history day-review">
      <label className="field">
        Tag
        <Select value={day.day} options={days.map((d) => [d.day, dayLabel(d.day)] as const)} onChange={setPicked} />
      </label>
      <p>
        {total === 1 ? 'Eine Partie' : `${total} Partien`}: {gamesText(day.rounds)}. {players.length === 1 ? 'Eine Person hat' : `${players.length} Personen haben`} mitgespielt.
      </p>
      <h3>Wer war dabei</h3>
      <ul className="people">
        {players.map((p, i) => (
          <li key={p.id} className={p.id === me ? 'mine' : ''}>
            <span className="who">
              <SeriesKey style={seriesStyle(i)} />
              <span>
                {nameOf(p)}
                {p.guest && ' (Gast)'}
              </span>
              <b>{decimal(p.points)}</b>
            </span>
            <span className="title">{p.title.name}</span>
            <span className="small">{p.title.detail}</span>
            <span className="small">
              {p.rounds} von {total} {total === 1 ? 'Partie' : 'Partien'}, {p.wins === 0 ? 'kein Sieg' : p.wins === 1 ? 'ein Sieg' : `${p.wins} Siege`}
            </span>
          </li>
        ))}
      </ul>
      <p className="small">Die Zahl sind Tagespunkte, damit sich verschiedene Spiele vergleichen lassen: Je Partie gibt es einen Punkt für jeden Mitspieler, den man hinter sich lässt, bei Gleichstand einen halben. Computer zählen nicht.</p>
      {total > 1 && players.length > 1 && (
        <>
          <h3>Verlauf des Tages</h3>
          <LineChart
            key={day.day}
            series={players.map((p, i) => ({ id: p.id, name: nameOf(p), points: lines[i]!, mine: p.id === me }))}
            xCount={total + 1}
            baseline={0}
            label="Tagespunkte nach jeder Partie"
            xLabel={(x) => (x === 0 ? 'Start' : `Partie ${x}: ${tableGameName(day.rounds[x - 1]!.game)}`)}
            fmt={(y) => decimal(y)}
          />
        </>
      )}
      <h3>{total === 1 ? 'Die Partie' : 'Die Partien'}</h3>
      <ol className="rounds">
        {day.rounds.map((r, i) => {
          const leader = lead[i] == null ? null : players[lead[i]!]!;
          return (
            <li key={r.t + i}>
              <b>
                {i + 1}. {tableGameName(r.game)}
              </b>
              <span className="small">
                {!hasPoints(r.game) ? '' : `${r.deals} ${dealUnit(r.game, r.deals)}, `}zu Ende um {clockLabel(r.t)} Uhr
              </span>
              <span className="pts">
                {[...r.players]
                  .sort((a, b) => b.points - a.points)
                  .map((p, k) => (
                    <span key={p.id + k}>
                      {nameOf(p)} {!hasPoints(r.game) ? p.won && <b>{p.id === me ? 'gewinnst' : 'gewinnt'}</b> : <b>{formatPoints(p.points)}</b>}
                    </span>
                  ))}
              </span>
              {leader && total > 1 && (
                <span>
                  {nameOf(leader)} {leader.id === me ? 'übernimmst' : 'übernimmt'} die Führung in der Tageswertung.
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <p className="small">
        Gezählt wird jede zu Ende gespielte Partie. Was nach Mitternacht gespielt wird, gehört noch zum Tag davor.{day.rounds.some((r) => r.game === 'maumau' || r.game === 'romme') && ' Bei Mau-Mau und Rommé sind die Punkte Minuspunkte.'}
      </p>
    </div>
  );
}
