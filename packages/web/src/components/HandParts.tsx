/** Bausteine der gespeicherten Blätter, gleich für alle Spiele: die Liste und die Tabelle „Damals und jetzt“. */
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import type { Account } from '../account';
import { serverBase } from '../error-report';
import { shortDate, shortDateTime } from '../format';
import { loadOnline } from '../online-choice';
import type { CompareRow } from '../saved-hands';
import { deleteHand, handsAccount } from '../saved-hands-store';
import { Dialog } from './Dialog';
import { Select } from './Field';
import { AccountSetup } from './AccountSetup';

/** Eine Zeile der Liste, für jedes Spiel gleich. */
export interface HandRow {
  id: string;
  t: number;
  title: string;
  score: string;
  /** Kommt hinter das Datum. */
  text: string;
  /** Ergebnisse der weiteren Versuche. */
  tries: string[];
}

/** Liste der gespeicherten Blätter eines Spiels. */
export function HandList<H>({ load, open: openHand, onExit, onOpen, onReplay }: { load: () => Promise<{ hands: HandRow[]; error: string | null }>; open: (id: string) => Promise<H>; onExit: () => void; onOpen: (at: 'spiel' | 'vergleich', hand: H) => void; /** Knopf „Ansehen“ anbieten. */ onReplay?: (hand: H) => void }) {
  const server = serverBase();
  const [account, setAccount] = useState<Account | null>(handsAccount);
  const [list, setList] = useState<HandRow[] | null>(null);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    const r = await load();
    setList(r.hands);
    setError(r.error ?? '');
  }, [load]);
  useEffect(() => void refresh(), [refresh, account]);
  const attempt = (f: () => Promise<void>) => void f().catch((e: Error) => setError(e.message));
  const open = (at: 'spiel' | 'vergleich', id: string) => attempt(async () => onOpen(at, await openHand(id)));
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
                <b>{h.title}</b> <span className="nowrap">{h.score}</span>
                <div className="small">
                  {shortDate(new Date(h.t).toISOString())}, {h.text}
                </div>
                {h.tries.length > 0 && <div className="small">Nochmal gespielt: {h.tries.join(', ')}</div>}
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
                    {onReplay && <button onClick={() => attempt(async () => onReplay(await openHand(h.id)))}>Ansehen</button>}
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

export interface CompareData<T> {
  before: string;
  after: string;
  /** Größer null: diesmal besser. */
  gain: number;
  rows: CompareRow[];
  turn: string | null;
  tricks: { before: T | null; after: T | null; same: boolean }[];
}

/** Ein Stich als kleine Karten; die eigene Karte ist hervorgehoben, die höchste umrandet. */
export function CompareTrickCards({ cards, note }: { cards: { key: number; who: string; label: string; src: string; mine: boolean; win: boolean }[]; note: string }) {
  return (
    <>
      <div className="cmp-cards">
        {cards.map((c) => (
          <figure key={c.key} className={c.mine ? 'mine' : undefined}>
            <img src={c.src} alt={`${c.who}: ${c.label}${c.win ? ' (gewinnt)' : ''}`} className={c.win ? 'win' : undefined} />
            <figcaption>{c.who}</figcaption>
          </figure>
        ))}
      </div>
      <span className="small">{note}</span>
    </>
  );
}

/** Damals und jetzt nebeneinander: Ergebnis, erste andere Stelle und alle Stiche. `x` null: Der Versuch passt nicht mehr zu den Regeln. */
export function CompareDialog<T>({ x, tries, n, setN, trick, same = 'Alle Karten fielen genau wie damals.', onList, onPlay }: { x: CompareData<T> | null; tries: readonly { t: number }[]; n: number; setN: (n: number) => void; trick: (t: T | null) => ReactNode; /** Satz, wenn alles gleich lief. */ same?: string; onList: () => void; onPlay: () => void }) {
  const first = x ? x.tricks.findIndex((t) => !t.same) : -1;
  const skipped = !x ? 0 : first < 0 ? x.tricks.length : first;
  return (
    <Dialog title="Damals und jetzt" wide onClose={onList}>
      {tries.length > 1 && (
        <label className="field">
          Versuch
          <Select value={n} options={tries.map((t, i) => [i, `${i + 1}. Versuch, ${shortDateTime(new Date(t.t).toISOString())}`] as const)} onChange={setN} />
        </label>
      )}
      {!x ? (
        <p>Dieser Versuch lässt sich mit der heutigen Version nicht mehr nachspielen.</p>
      ) : (
        <>
          <p className={`big ${x.gain > 0 ? 'plus' : x.gain < 0 ? 'minus' : ''}`}>
            {x.after} statt {x.before} für dich
          </p>
          <p>{x.turn ?? (skipped === x.tricks.length ? same : '')}</p>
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
                      <td>{trick(t.before)}</td>
                      <td>{trick(t.after)}</td>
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
