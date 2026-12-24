/** Warteraum an einem Turniertisch: wer noch fehlt, und nach der Wartezeit ohne die Fehlenden anfangen. */
import { useEffect, useState } from 'react';
import type { TurnierTableView, WatchInfo } from '../net/protocol';
import { Dialog } from './Dialog';
import type { OnlineSession } from './Online';
import { LobbyWatchers } from './Watchers';

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function TurnierLobby({ s, view, names, me, watch, reconnecting, onLeave }: { s: Extract<OnlineSession, { kind: 'client' }>; view: TurnierTableView; names: string[]; me: number; watch: WatchInfo; reconnecting: boolean; onLeave: () => void }) {
  const [now, setNow] = useState(Date.now);
  const [until, setUntil] = useState(() => Date.now() + view.waitMs);
  useEffect(() => {
    setUntil(Date.now() + view.waitMs);
    setNow(Date.now());
  }, [view]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Math.ceil((until - now) / 1000));
  const missing = view.missing.join(', ');
  return (
    <div className="app">
      <Dialog title={`${view.name}, Tisch\u00a0${view.table}`}>
        <p>
          Runde {view.round} von {view.rounds}. {reconnecting ? 'Verbindung unterbrochen, verbinde neu …' : 'Es geht von selbst los, sobald alle da sind.'}
        </p>
        <h3 className="sub">Am Tisch</h3>
        <ol className="lobby">
          {names.map((n, i) => (
            <li key={n + i}>
              {n}
              {i === me ? ' (du)' : ''}
            </li>
          ))}
          {view.missing.map((n) => (
            <li key={'fehlt ' + n} className="small">
              {n} fehlt noch
            </li>
          ))}
        </ol>
        <LobbyWatchers info={watch} />
        {me >= 0 && missing && <p className="small">{left > 0 ? `In ${clock(left)} könnt ihr auch ohne ${missing} anfangen. Dann spielt ein Computer, bis jemand nachkommt.` : `Ihr müsst nicht länger auf ${missing} warten. Ein Computer spielt, bis jemand nachkommt.`}</p>}
        <div className="row end">
          <button onClick={onLeave}>Zum Turnier</button>
          {me >= 0 && missing && (
            <button className="primary" disabled={left > 0} onClick={() => s.link.send({ t: 'start', rounds: 1, level: 'mittel' })}>
              Ohne die Fehlenden anfangen
            </button>
          )}
        </div>
      </Dialog>
    </div>
  );
}
