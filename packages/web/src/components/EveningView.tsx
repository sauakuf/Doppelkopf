import { useMemo, useState } from 'react';
import { type GameState, replayReport } from '@doppelkopf/engine';
import { type TurningPoint, eveningCurve, eveningFacts, eveningTitles, leaders, turningPoints, turningText } from '../evening';
import { formatPoints } from '../points';
import { contractLabel, myPlayer, playerName } from '../table-info';
import type { Table } from '../useTable';
import { Dialog } from './Dialog';
import { HeadlineDialog } from './HeadlineView';
import { LineChart, SeriesKey, seriesStyle } from './LineChart';
import { Replay } from './Replay';

const COUNT = ['', 'Das Spiel, das', 'Zwei Spiele, die', 'Drei Spiele, die'];
const tone = (n: number) => (n > 0 ? 'plus' : n < 0 ? 'minus' : '');

/** Rückblick auf den Abend: Punktekurve mit den Wendepunkten (Tipp öffnet das Replay), darunter ein Titel für jeden. */
export function EveningDialog({ table, onClose }: { table: Table; onClose: () => void }) {
  const s = table.session;
  const me = myPlayer(table);
  const name = (p: number) => playerName(table, p);
  const { curve, turns, titles } = useMemo(() => ({ curve: eveningCurve(s), turns: turningPoints(s), titles: eveningTitles(eveningFacts(s)) }), [s]);
  const [replay, setReplay] = useState<{ index: number; game: GameState } | null>(null);
  // Zurück aus dem Replay: wieder auf dem Spiel stehen, von dem man kam.
  const [last, setLast] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  /** Bild mit der Schlagzeile: offen, oder gerade geschlossen (dann steht der Fokus wieder auf seinem Knopf). */
  const [picture, setPicture] = useState<'offen' | 'war offen' | null>(null);

  if (replay) {
    const seats = s.games[replay.index]!.seatPlayers;
    return <Replay game={replay.game} name={(seat) => name(seats[seat]!)} human={seats.indexOf(me)} back="Zurück zum Rückblick" onClose={() => setReplay(null)} />;
  }
  if (picture === 'offen') return <HeadlineDialog session={s} onClose={() => setPicture('war offen')} />;
  const open = (index: number) => {
    try {
      setReplay({ index, game: replayReport(s.games[index]!.report) });
      setLast(index);
      setPicture(null);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };
  const first = leaders(s.totals);
  const names = first.map((p) => (name(p) === 'Du' ? 'du' : name(p)));
  const top = formatPoints(s.totals[first[0]!]!);
  const headline =
    first.length > 1
      ? `Gleichstand an der Spitze mit ${top}: ${names.slice(0, -1).join(', ')} und ${names.at(-1)}.`
      : `${name(first[0]!)} ${first[0] === me ? 'gewinnst' : 'gewinnt'} den Abend mit ${top}.`;
  const order = s.players.map((_, p) => p).sort((a, b) => s.totals[b]! - s.totals[a]!);

  return (
    <Dialog title="Rückblick auf den Abend" wide onClose={onClose}>
      <div className="stats history evening">
        <p>
          {s.games.length} Spiele. {headline}
        </p>
        <LineChart
          series={s.players.map((_, p) => ({ id: String(p), name: name(p), points: curve.lines[p]!, mine: p === me }))}
          xCount={curve.xLabels.length}
          baseline={0}
          label="Punktestand nach jedem Spiel"
          xLabel={(x) => curve.xLabels[x]!}
          fmt={formatPoints}
          marks={turns.map((t, i) => ({ x: t.game + 1, label: String(i + 1) }))}
        />
        {turns.length > 0 && (
          <>
            <h3>{COUNT[turns.length]} den Abend entschieden {turns.length === 1 ? 'hat' : 'haben'}</h3>
            <ol className="turns">
              {turns.map((t, i) => (
                <li key={t.game}>
                  <Turn t={t} no={i + 1} table={table} name={name} focus={t.game === last} onOpen={() => open(t.game)} />
                </li>
              ))}
            </ol>
            {failed && <p className="small" role="alert">Dieses Spiel lässt sich nicht mehr nachspielen.</p>}
          </>
        )}
        <h3>Titel des Abends</h3>
        <ul className="titles">
          {order.map((p) => (
            <li key={p} className={p === me ? 'mine' : ''}>
              <span className="who">
                <SeriesKey style={seriesStyle(p)} />
                {name(p)}
                <span className="num">{formatPoints(s.totals[p]!)}</span>
              </span>
              <span className="title">{titles[p]!.name}</span>
              <span className="small">{titles[p]!.detail}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="row end">
        <button
          autoFocus={picture === 'war offen'}
          onClick={() => {
            setPicture('offen');
            setLast(null);
          }}
        >
          Schlagzeile als Bild
        </button>
        <button className="primary" onClick={onClose}>
          Schließen
        </button>
      </div>
    </Dialog>
  );
}

function Turn({ t, no, table, name, focus, onOpen }: { t: TurningPoint; no: number; table: Table; name: (p: number) => string; focus: boolean; onOpen: () => void }) {
  const g = table.session.games[t.game]!;
  const c = g.report.contract;
  const who = (seat: number) => name(g.seatPlayers[seat]!);
  // Am Tisch heißt die stille Hochzeit „Normalspiel“; ohne sie wären hier die dreifachen Punkte ein Rätsel.
  const what = c.type === 'stille-hochzeit' ? `Stille Hochzeit von ${who(c.soloist) === 'Du' ? 'dir' : who(c.soloist)}` : contractLabel(c, who);
  return (
    <button onClick={onOpen} autoFocus={focus}>
      <span className="no">{no}</span>
      <span className="body">
        <b>
          Spiel {t.game + 1}: {what}
        </b>
        <span>{turningText(t, table.session, name)}</span>
        <span className="pts">
          {g.seatPlayers.map((p, seat) => {
            const n = g.report.result.scores[seat]!;
            return (
              <span key={p}>
                {name(p)} <b className={tone(n)}>{formatPoints(n)}</b>
              </span>
            );
          })}
        </span>
        <span className="go">Replay ansehen</span>
      </span>
    </button>
  );
}
