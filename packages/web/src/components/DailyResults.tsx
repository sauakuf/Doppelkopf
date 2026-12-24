import { type ReactNode, useEffect, useState } from 'react';
import { type Account, liga, loadAccount } from '../account';
import { type RankedBoard, dailyDate, dailyRanks, daysBefore } from '../daily';
import type { DailyGameId, DailyStore } from '../daily-store';
import { DailyNav } from './DailyNav';
import { serverBase } from '../error-report';
import { loadOnline } from '../online-choice';
import { formatPoints } from '../points';
import { Dialog } from './Dialog';
import { AccountSetup } from './AccountSetup';
import { TextShareButton } from './Share';
import { Select } from './Field';

/** So viele Tage zurück lassen sich die Ergebnisse ansehen. */
const DAYS_BACK = 6;

/** Einführung vor dem Spiel; `children` erklärt, was gespielt wird. `onRules`: die Regeln des Spiels zeigen. */
export function DailyIntro({ game, day, children, onLater, onEarlier, onStart, onRules }: { game: DailyGameId; day: string; children: ReactNode; onLater: () => void; onEarlier: () => void; onStart: () => void; onRules?: () => void }) {
  return (
    <Dialog title="Blatt des Tages" onClose={onLater}>
      {children}
      <DailyNav game={game} day={day} />
      <div className="row end">
        {onRules && <button onClick={onRules}>Regeln lernen</button>}
        <button onClick={onLater}>Später</button>
        <button onClick={onEarlier}>Frühere Tage</button>
        <button className="primary" autoFocus onClick={onStart}>
          Karten aufnehmen
        </button>
      </div>
    </Dialog>
  );
}

interface Compare<S> {
  store: DailyStore<S>;
  /** Ein Ergebnis in Worten. */
  text: (s: S) => string;
  today: string;
}

/** Eigenes Ergebnis und Tagesliste, auch für frühere Tage. `name`: Spiel im geteilten Text. */
export function DailyResults<S extends { points: number }>({ name, store, text, today, onClose, onGame, onPlay }: Compare<S> & { name: string; onClose: () => void; onGame?: () => void; onPlay?: () => void }) {
  // Wer heute noch nicht gespielt hat, sieht nur frühere Tage, damit nichts verraten wird.
  const days = Array.from({ length: DAYS_BACK + 1 }, (_, i) => daysBefore(today, i)).slice(onPlay ? 1 : 0);
  const [day, setDay] = useState(days[0]!);
  const mine = store.result(day);
  const server = serverBase();
  const [account, setAccount] = useState<Account | null>(() => (server ? loadAccount(server) : null));
  const dayName = (d: string) => (d === today ? 'Heute' : d === daysBefore(today, 1) ? 'Gestern' : dailyDate(d));
  return (
    <Dialog title="Blatt des Tages" onClose={onClose}>
      <label className="field">
        Tag
        <Select value={day} options={days.map((d) => [d, dayName(d)])} onChange={setDay} />
      </label>
      {mine ? (
        <>
          <p className={`big ${mine.points > 0 ? 'plus' : mine.points < 0 ? 'minus' : ''}`}>{formatPoints(mine.points)} für dich</p>
          <p className="small">{text(mine)}</p>
        </>
      ) : (
        <p className="small">An diesem Tag hast du auf diesem Gerät nicht gespielt.</p>
      )}
      <DailyNav game={store.game} day={today} />
      {!server ? (
        <p className="small">Zum Vergleichen mit anderen brauchst du einen Server. Trag ihn unter „Online spielen“ ein.</p>
      ) : (
        <>
          <Board key={`${day}:${account?.id}`} store={store} text={text} server={server} account={account} day={day} today={today} />
          {!account && (
            <AccountSetup
              serverUrl={server}
              suggestedName={loadOnline().name.trim()}
              onDone={setAccount}
              intro="Mit einem Spielerkonto erscheint dein Ergebnis in der Liste. Es hat kein Passwort: Du bekommst einen Anmeldecode für weitere Geräte."
            />
          )}
        </>
      )}
      <div className="row end">
        {mine && (
          <TextShareButton title="Blatt des Tages" label="Ergebnis teilen" text={() => `${name}, Blatt des Tages vom ${dailyDate(day)}: ${formatPoints(mine.points)} (${text(mine)})`} />
        )}
        {onGame && day === today && <button onClick={onGame}>Spiel ansehen</button>}
        {onPlay && <button onClick={onPlay}>Heute spielen</button>}
        <button className="primary" onClick={onClose}>
          Zurück zum Tisch
        </button>
      </div>
    </Dialog>
  );
}

/** Tagesliste vom Server, für alle Konten oder eine der eigenen Gruppen. Schickt vorher das eigene Ergebnis. */
function Board<S extends { points: number }>({ store, text, server, account, day, today }: Compare<S> & { server: string; account: Account | null; day: string }) {
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([]);
  const [group, setGroup] = useState('');
  const [board, setBoard] = useState<RankedBoard<S> | null>(null);
  const [error, setError] = useState('');
  const [sendError, setSendError] = useState('');
  useEffect(() => {
    if (!account) return;
    let live = true;
    liga<{ groups: { id: string; name: string }[] }>(server, 'konto', { secret: account.secret }).then(
      (r) => live && setGroups(r.groups),
      () => undefined, // Ohne Gruppen bleibt die Liste aller Konten.
    );
    return () => {
      live = false;
    };
  }, [server, account]);
  useEffect(() => {
    let live = true;
    setBoard(null);
    setError('');
    setSendError('');
    void (async () => {
      if (account) await store.send(account, today).catch((e: Error) => live && setSendError(e.message));
      try {
        const b = await liga<RankedBoard<S>>(server, 'tages-liste', { day, game: store.game, ...(account && group ? { secret: account.secret, group } : {}) });
        if (live) setBoard(b);
      } catch (e) {
        if (live) setError((e as Error).message);
      }
    })();
    return () => {
      live = false;
    };
  }, [store, server, account, day, today, group]);
  const ranks = board ? dailyRanks(board.players) : [];
  return (
    <>
      {groups.length > 0 && (
        <label className="field">
          Vergleich mit
          <Select value={group} options={[['', 'allen'], ...groups.map((g) => [g.id, `Gruppe ${g.name}`] as const)]} onChange={setGroup} />
        </label>
      )}
      {sendError && !error && <p className="small error">Dein Ergebnis ist noch nicht in der Liste: {sendError}</p>}
      {error ? (
        <p className="small error">{error}</p>
      ) : !board ? (
        <p className="small">Lade die Ergebnisse …</p>
      ) : board.players.length === 0 ? (
        <p className="small">Für diesen Tag hat noch niemand ein Ergebnis eingetragen.</p>
      ) : (
        <table className="items daily-board">
          <thead>
            <tr>
              <th className="num">Platz</th>
              <th>Name</th>
              <th>Spiel</th>
              <th className="num">Punkte</th>
            </tr>
          </thead>
          <tbody>
            {board.players.map((p, i) => (
              <tr key={p.id} className={p.id === account?.id ? 'mine' : undefined}>
                <td className="num">{ranks[i]}</td>
                <td>{p.name}</td>
                <td className="small">{text(p)}</td>
                <td className="num">{formatPoints(p.points)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
