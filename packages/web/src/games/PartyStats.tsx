/** Statistik-Dialog für Schafkopf, Mau-Mau, „Stiche ansagen“, Schwimmen, Rommé und Dog: Übersicht je Spieler und letzte Partien. */
import { type ReactNode, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Dialog } from '../components/Dialog';
import { Select } from '../components/Field';
import { logPartyErfolge } from '../erfolge-log';
import { AccountsContext } from '../table-accounts';
import { noteOnlineFinished } from '../konto-frage';
import { percent, shortDateTime } from '../format';
import { ME, type Party, type StatGame, type Tally, loadParties, recordParty, sumParties } from './party-stats';

export interface StatColumn {
  label: string;
  /** Ausführlich, als Hinweis beim Zeigen. */
  title?: string;
  value: (t: Tally) => string;
}

/** Zähler lesen, 0 wenn es ihn nicht gibt. */
export const count = (t: Tally, f: string): number => t[f] ?? 0;
/** „12 · 58 %“: wie oft, und Anteil davon in `part`; „–“, wenn nie. */
export const share = (t: Tally, all: string, part: string): string => (count(t, all) ? `${count(t, all)} · ${percent(count(t, part), count(t, all))}` : '–');

/** Läuft am Tisch mit: trägt nach jedem Spiel ein. `party` ist null ohne Tisch und für Zuschauer. */
export function usePartyStats(game: StatGame, party: Party | null, online: boolean): void {
  const first = useRef(true);
  const accounts = useContext(AccountsContext);
  useEffect(() => {
    if (party) {
      logPartyErfolge(party, first.current, online, accounts);
      recordParty(game, party, online);
      if (online && party.done) noteOnlineFinished();
    }
    first.current = false;
  }, [game, online, party?.id, party?.games, party?.done]);
}

const RECENT = 30;
type Filter = 'alle' | 'computer' | 'online';

export function PartyStats({ game, title, columns, levels, help, mine, onClose }: { game: StatGame; title: string; columns: readonly StatColumn[]; levels: Readonly<Record<string, string>>; help: ReactNode; /** Unter der Übersicht: mehr zu den eigenen Zahlen. */ mine?: (t: Tally) => ReactNode; onClose: () => void }) {
  const [tab, setTab] = useState<'uebersicht' | 'partien'>('uebersicht');
  const [filter, setFilter] = useState<Filter>('alle');
  const all = useMemo(() => loadParties(game), [game]);
  const entries = useMemo(() => all.filter((e) => filter === 'alle' || e.online === (filter === 'online')), [all, filter]);
  const rows = useMemo(() => sumParties(entries), [entries]);
  const name = (key: string) => key.replace(/^Computer \((\w+)\)$/, (_, l: string) => `Computer (${levels[l] ?? l})`);
  return (
    <Dialog title={title} onClose={onClose} wide>
      <div className="row tabs" role="tablist">
        {([['uebersicht', 'Übersicht'], ['partien', 'Letzte Partien']] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'primary' : ''} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="stats history">
        {all.length > 0 && (
          <label className="field">
            Partien
            <Select<Filter> value={filter} options={[['alle', 'alle'], ['computer', 'gegen Computer'], ['online', 'online']]} onChange={setFilter} />
          </label>
        )}
        {!entries.length ? (
          <p className="small">{all.length ? 'Hier gibt es noch keine Partien.' : 'Noch kein Spiel beendet. Die Statistik füllt sich mit jedem Spiel, gegen den Computer und online.'}</p>
        ) : tab === 'uebersicht' ? (
          <>
            <div className="stats-scroll">
              <table className="skat-stats">
                <thead>
                  <tr>
                    <th>Spieler</th>
                    {columns.map((c) => (
                      <th key={c.label} className="num" title={c.title}>
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.key} className={r.key === ME ? 'mine' : ''}>
                      <td>{name(r.key)}</td>
                      {columns.map((c) => (
                        <td key={c.label} className="num">
                          {c.value(r.tally)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="small">{help}</p>
            {mine && rows[0]?.key === ME && mine(rows[0].tally)}
          </>
        ) : (
          <ul className="small">
            {entries.slice(0, RECENT).map((e) => (
              <li key={e.id}>
                <b>{shortDateTime(e.t)}</b>
                {e.online ? ' · online' : ''} · {e.games === 1 ? '1 Spiel' : `${e.games} Spiele`}
                {e.done ? '' : ' · nicht beendet'}: {e.keys.map((k, i) => `${name(k)} ${e.results[i] ?? ''}`).join(' · ')}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="row end">
        <button className="primary" onClick={onClose}>
          Schließen
        </button>
      </div>
    </Dialog>
  );
}
