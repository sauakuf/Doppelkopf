/** Gespeicherte Blätter: Liste, noch einmal spielen und der Vergleich mit damals. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cardLabel } from '@doppelkopf/engine';
import { type Account } from '../account';
import { serverBase } from '../error-report';
import { shortDate, shortDateTime } from '../format';
import { partyLabel } from '../labels';
import { loadOnline } from '../online-choice';
import { formatPoints } from '../points';
import type { Prefs } from '../prefs';
import { type CompareTrick, type HandSummary, type SavedHand, compareGames, nameIn, seedOf } from '../saved-hands';
import { addTry, deleteHand, handsAccount, listHands, loadHand } from '../saved-hands-store';
import { tableFromShared } from '../share';
import { cardSrc } from '../table-info';
import { useTable } from '../useTable';
import { Dialog } from './Dialog';
import { Select } from './Field';
import { GameScreen } from './GameScreen';
import { AccountSetup } from './LeagueView';

type View = { at: 'liste' } | { at: 'spiel' | 'vergleich'; hand: SavedHand };

export function SavedHands({ prefs, onExit }: { prefs: Prefs; onExit: () => void }) {
  const [view, setView] = useState<View>({ at: 'liste' });
  if (view.at === 'spiel') return <PlayHand hand={view.hand} prefs={prefs} onList={() => setView({ at: 'liste' })} onDone={(hand) => setView({ at: 'vergleich', hand })} />;
  if (view.at === 'vergleich') return <HandCompare hand={view.hand} onList={() => setView({ at: 'liste' })} onPlay={() => setView({ at: 'spiel', hand: view.hand })} />;
  return <HandList onExit={onExit} onOpen={(at, hand) => setView({ at, hand })} />;
}

function HandList({ onExit, onOpen }: { onExit: () => void; onOpen: (at: 'spiel' | 'vergleich', hand: SavedHand) => void }) {
  const server = serverBase();
  const [account, setAccount] = useState<Account | null>(handsAccount);
  const [list, setList] = useState<HandSummary[] | null>(null);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    const r = await listHands();
    setList(r.hands);
    setError(r.error ?? '');
  }, []);
  useEffect(() => void refresh(), [refresh, account]);
  const attempt = (f: () => Promise<void>) => void f().catch((e: Error) => setError(e.message));
  const open = (at: 'spiel' | 'vergleich', id: string) => attempt(async () => onOpen(at, await loadHand(id)));
  return (
    <Dialog title="Gespeicherte Blätter" onClose={onExit}>
      <p className="small">Nach jedem Spiel kannst du dein Blatt speichern und es hier noch einmal spielen. Danach siehst du, was anders lief.</p>
      {error && <p className="small error">{error}</p>}
      {!list ? (
        <p className="small">Lade die Blätter …</p>
      ) : list.length === 0 ? (
        <p>Noch kein Blatt gespeichert. Den Knopf „Blatt speichern“ findest du in der Abrechnung nach dem Spiel.</p>
      ) : (
        <ul className="hands-list">
          {list.map((h) => (
            <li key={h.id}>
              <div>
                <b>{h.kind}</b> <span className="nowrap">{formatPoints(h.points)}</span>
                <div className="small">
                  {shortDate(new Date(h.t).toISOString())}, {partyLabel(h.party)} mit {h.eyes} Augen, am Tisch: {h.others.join(', ')}
                </div>
                {h.tries.length > 0 && <div className="small">Nochmal gespielt: {h.tries.map(formatPoints).join(', ')}</div>}
              </div>
              <div className="row">
                {asking === h.id ? (
                  <>
                    <button
                      onClick={() =>
                        attempt(async () => {
                          await deleteHand(h.id);
                          setAsking(null);
                          await refresh();
                        })
                      }
                    >
                      Wirklich löschen
                    </button>
                    <button onClick={() => setAsking(null)}>Behalten</button>
                  </>
                ) : (
                  <>
                    <button className="primary" onClick={() => open('spiel', h.id)}>
                      Nochmal spielen
                    </button>
                    {h.tries.length > 0 && <button onClick={() => open('vergleich', h.id)}>Vergleich</button>}
                    <button onClick={() => setAsking(h.id)}>Löschen</button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {!account &&
        (server ? (
          <AccountSetup
            serverUrl={server}
            suggestedName={loadOnline().name.trim()}
            onDone={setAccount}
            intro="Ohne Spielerkonto liegen die Blätter nur auf diesem Gerät. Mit Konto merkt sie sich der Server, und du findest sie auf allen deinen Geräten."
          />
        ) : (
          <p className="small">Die Blätter liegen auf diesem Gerät. Mit einem Server (unter „Online spielen“) und einem Spielerkonto findest du sie auf allen deinen Geräten.</p>
        ))}
      <div className="row end">
        <button className={list?.length ? undefined : 'primary'} onClick={onExit}>
          Zurück zum Tisch
        </button>
      </div>
    </Dialog>
  );
}

function PlayHand({ hand, prefs, onList, onDone }: { hand: SavedHand; prefs: Prefs; onList: () => void; onDone: (h: SavedHand) => void }) {
  const [ready, setReady] = useState(false);
  // Für Menschen von damals spielt ein starker Computer, sobald es anders läuft.
  const [start] = useState(() => tableFromShared({ ...hand.game, levels: hand.game.levels.map((l) => l ?? 'schwer') }, 'start'));
  const ctl = useTable(() => start, { blockMs: prefs.blockSeconds * 1000, paused: !ready, persist: false, botSeed: seedOf(hand.id), script: hand.game.actions });
  const { game } = ctl.table;
  const done = useRef<SavedHand | null>(null);
  const [error, setError] = useState('');
  // Gleich nach der letzten Karte festhalten, auch wenn man den Vergleich nicht mehr öffnet.
  useEffect(() => {
    if (game.phase !== 'finished' || done.current) return;
    const now = Date.now();
    done.current = { ...hand, tries: [...hand.tries, { t: now, actions: game.actions }] };
    addTry(hand, game.actions, now).catch((e: Error) => setError(e.message));
  }, [game, hand]);
  return (
    <>
      <GameScreen
        ctl={ctl}
        prefs={prefs}
        paused={!ready}
        tools={<button onClick={onList}>Zurück zur Liste</button>}
        notes={error ? <span>Versuch nicht gespeichert: {error}</span> : undefined}
        onNewRound={onList}
        daily={{ title: `Gespeichertes Blatt vom ${shortDate(new Date(hand.t).toISOString())}`, endLabel: 'Mit damals vergleichen', onGameEnd: () => done.current && onDone(done.current), saved: true }}
      />
      {!ready && (
        <Dialog title="Nochmal spielen" onClose={onList}>
          <p>Du bekommst dieselben Karten auf demselben Platz wie am {shortDate(new Date(hand.t).toISOString())}.</p>
          <p className="small">Solange du dieselben Karten legst wie damals, spielen auch die anderen genau wie damals. Sobald du etwas anderes legst, entscheiden Computer für sie.</p>
          <div className="row end">
            <button onClick={onList}>Zurück zur Liste</button>
            <button className="primary" autoFocus onClick={() => setReady(true)}>
              Karten aufnehmen
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

/** Damals und jetzt nebeneinander: Ergebnis, erste andere Stelle und alle Stiche. */
export function HandCompare({ hand, onList, onPlay }: { hand: SavedHand; onList: () => void; onPlay: () => void }) {
  const last = hand.tries.length - 1;
  const [n, setN] = useState(last);
  const x = useMemo(() => {
    try {
      return compareGames(hand.game, hand.tries[n]!.actions);
    } catch {
      return null;
    }
  }, [hand, n]);
  const name = nameIn(hand.game);
  const same = x ? x.tricks.findIndex((t) => !t.same) : -1;
  const skipped = !x ? 0 : same < 0 ? x.tricks.length : same;
  const gain = x ? x.points.after - x.points.before : 0;
  const cell = (t: CompareTrick | null) =>
    t ? (
      <>
        <div className="cmp-cards">
          {t.plays.map((p) => (
            <figure key={p.seat} className={p.seat === hand.game.human ? 'mine' : undefined}>
              <img src={cardSrc(p.card)} alt={`${name(p.seat)}: ${cardLabel(p.card)}${p.seat === t.winner ? ' (gewinnt)' : ''}`} className={p.seat === t.winner ? 'win' : undefined} />
              <figcaption>{name(p.seat)}</figcaption>
            </figure>
          ))}
        </div>
        <span className="small">
          {name(t.winner)}, {t.eyes} Augen
        </span>
      </>
    ) : (
      '–'
    );
  return (
    <Dialog title="Damals und jetzt" wide onClose={onList}>
      {hand.tries.length > 1 && (
        <label className="field">
          Versuch
          <Select value={n} options={hand.tries.map((t, i) => [i, `${i + 1}. Versuch, ${shortDateTime(new Date(t.t).toISOString())}`] as const)} onChange={setN} />
        </label>
      )}
      {!x ? (
        <p>Dieser Versuch lässt sich mit der heutigen Version nicht mehr nachspielen.</p>
      ) : (
        <>
          <p className={`big ${gain > 0 ? 'plus' : gain < 0 ? 'minus' : ''}`}>
            {formatPoints(x.points.after)} statt {formatPoints(x.points.before)} für dich
          </p>
          <p>{x.turn ?? (skipped === x.tricks.length ? 'Alle Karten fielen genau wie damals.' : '')}</p>
          <table className="items cmp">
            <thead>
              <tr>
                <th />
                <th>Damals</th>
                <th>Jetzt</th>
              </tr>
            </thead>
            <tbody>
              {x.rows.map((r) => (
                <tr key={r.label} className={r.before === r.after ? undefined : 'diff'}>
                  <th scope="row">{r.label}</th>
                  <td>{r.before}</td>
                  <td>{r.after}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {skipped < x.tricks.length && (
            <>
              <h3 className="sub">Stich für Stich</h3>
              {skipped > 0 && <p className="small">{skipped === 1 ? 'Der erste Stich war gleich.' : `Die ersten ${skipped} Stiche waren gleich.`}</p>}
              <table className="items cmp cmp-tricks">
                <thead>
                  <tr>
                    <th>Stich</th>
                    <th>Damals</th>
                    <th>Jetzt</th>
                  </tr>
                </thead>
                <tbody>
                  {x.tricks.slice(skipped).map((t, i) => (
                    <tr key={i}>
                      <th scope="row">{skipped + i + 1}</th>
                      <td>{cell(t.before)}</td>
                      <td>{cell(t.after)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="small legend">
                <span className="winbox">grüner Rahmen</span>: gewinnt den Stich
              </p>
            </>
          )}
        </>
      )}
      <div className="row end">
        <button onClick={onPlay}>Nochmal spielen</button>
        {/* Ohne autoFocus: Der Vergleich ist lang und soll oben beginnen. */}
        <button className="primary" onClick={onList}>
          Zur Liste
        </button>
      </div>
    </Dialog>
  );
}
