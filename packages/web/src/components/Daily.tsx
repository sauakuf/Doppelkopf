import { useEffect, useState } from 'react';
import { type Account, liga, loadAccount } from '../account';
import { type DailyBoard, type DailyScore, dailyDate, dailyDay, dailyRanks, dailySeed, dailyTable, daysBefore } from '../daily';
import { dailyResult, keepDailyResult, loadDaily, saveDaily, sendDailyResults } from '../daily-store';
import { serverBase } from '../error-report';
import { partyLabel } from '../labels';
import { loadOnline } from '../online-choice';
import { formatPoints } from '../points';
import type { Prefs } from '../prefs';
import { useTable } from '../useTable';
import { Dialog } from './Dialog';
import { GameScreen } from './GameScreen';
import { AccountSetup } from './LeagueView';
import { TextShareButton } from './Share';

/** So viele Tage zurück lassen sich die Ergebnisse ansehen. */
const DAYS_BACK = 6;

/** Blatt des Tages: Einführung, das eine Spiel und danach der Vergleich mit den anderen. */
export function Daily({ prefs, onExit }: { prefs: Prefs; onExit: () => void }) {
  // Der Tag steht beim Öffnen fest: Wer über Mitternacht spielt, spielt sein Blatt zu Ende.
  const [day] = useState(() => dailyDay());
  const [saved] = useState(() => loadDaily(day));
  const [view, setView] = useState<'intro' | 'spiel' | 'liste'>(() => (dailyResult(day) ? 'liste' : saved ? 'spiel' : 'intro'));
  const ctl = useTable(() => saved ?? dailyTable(day), { blockMs: prefs.blockSeconds * 1000, paused: view !== 'spiel', persist: false, botSeed: dailySeed(day) });
  const { table } = ctl;
  useEffect(() => {
    if (view !== 'spiel') return;
    saveDaily(day, table);
    keepDailyResult(day, table);
  }, [view, day, table]);
  const done = table.game.phase === 'finished';

  if (view === 'spiel')
    return (
      <GameScreen
        ctl={ctl}
        prefs={prefs}
        paused={false}
        tools={<button onClick={onExit}>Zurück zum Tisch</button>}
        onNewRound={onExit}
        daily={{ title: `Blatt des Tages, ${dailyDate(day)}`, endLabel: 'Ergebnisse vergleichen', onGameEnd: () => setView('liste') }}
      />
    );
  if (view === 'liste') return <DailyResults today={day} onClose={onExit} onGame={done ? () => setView('spiel') : undefined} onPlay={dailyResult(day) ? undefined : () => setView('intro')} />;
  return (
    <Dialog title="Blatt des Tages" onClose={onExit}>
      <p>Heute, am {dailyDate(day)}, bekommen alle dieselben Karten, denselben Platz und dieselben drei Computer (Stärke „Könner“). Danach vergleicht ihr eure Punkte.</p>
      <ul className="small">
        <li>Es ist ein einzelnes Spiel nach den Hausregeln, ohne Pflichtsolo.</li>
        <li>Du hast einen Versuch. Unterbrechen geht, Karten zurücknehmen und Tipps nicht.</li>
        <li>Um Mitternacht gibt es ein neues Blatt.</li>
      </ul>
      <div className="row end">
        <button onClick={onExit}>Später</button>
        <button onClick={() => setView('liste')}>Frühere Tage</button>
        <button className="primary" autoFocus onClick={() => setView('spiel')}>
          Karten aufnehmen
        </button>
      </div>
    </Dialog>
  );
}

const scoreText = (s: DailyScore) => `${s.kind}, ${partyLabel(s.party)} mit ${s.eyes} Augen`;

function DailyResults({ today, onClose, onGame, onPlay }: { today: string; onClose: () => void; onGame?: () => void; onPlay?: () => void }) {
  // Wer heute noch nicht gespielt hat, sieht nur frühere Tage, damit nichts verraten wird.
  const days = Array.from({ length: DAYS_BACK + 1 }, (_, i) => daysBefore(today, i)).slice(onPlay ? 1 : 0);
  const [day, setDay] = useState(days[0]!);
  const mine = dailyResult(day);
  const server = serverBase();
  const [account, setAccount] = useState<Account | null>(() => (server ? loadAccount(server) : null));
  const dayName = (d: string) => (d === today ? 'Heute' : d === daysBefore(today, 1) ? 'Gestern' : dailyDate(d));
  return (
    <Dialog title="Blatt des Tages" onClose={onClose}>
      <label className="field">
        Tag
        <select value={day} onChange={(e) => setDay(e.target.value)}>
          {days.map((d) => (
            <option key={d} value={d}>
              {dayName(d)}
            </option>
          ))}
        </select>
      </label>
      {mine ? (
        <>
          <p className={`big ${mine.points > 0 ? 'plus' : mine.points < 0 ? 'minus' : ''}`}>{formatPoints(mine.points)} für dich</p>
          <p className="small">{scoreText(mine)}</p>
        </>
      ) : (
        <p className="small">An diesem Tag hast du auf diesem Gerät nicht gespielt.</p>
      )}
      {!server ? (
        <p className="small">Zum Vergleichen mit anderen brauchst du einen Server. Trag ihn unter „Online spielen“ ein.</p>
      ) : (
        <>
          <Board key={`${day}:${account?.id}`} server={server} account={account} day={day} today={today} />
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
          <TextShareButton title="Blatt des Tages" label="Ergebnis teilen" text={() => `Doppelkopf, Blatt des Tages vom ${dailyDate(day)}: ${formatPoints(mine.points)} (${scoreText(mine)})`} />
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
function Board({ server, account, day, today }: { server: string; account: Account | null; day: string; today: string }) {
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([]);
  const [group, setGroup] = useState('');
  const [board, setBoard] = useState<DailyBoard | null>(null);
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
      if (account) await sendDailyResults(account, today).catch((e: Error) => live && setSendError(e.message));
      try {
        const b = await liga<DailyBoard>(server, 'tages-liste', { day, ...(account && group ? { secret: account.secret, group } : {}) });
        if (live) setBoard(b);
      } catch (e) {
        if (live) setError((e as Error).message);
      }
    })();
    return () => {
      live = false;
    };
  }, [server, account, day, today, group]);
  const ranks = board ? dailyRanks(board.players) : [];
  return (
    <>
      {groups.length > 0 && (
        <label className="field">
          Vergleich mit
          <select value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="">allen</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                Gruppe {g.name}
              </option>
            ))}
          </select>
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
                <td className="small">{scoreText(p)}</td>
                <td className="num">{formatPoints(p.points)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
