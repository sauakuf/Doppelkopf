/** Zuschauer am Online-Tisch: wer zuschaut (für alle sichtbar), erlauben oder nicht, und wessen Karten man sieht. */
import type { Look, WatchInfo } from '../net/protocol';
import type { Table } from '../useTable';
import { sittersOf } from '../table-info';

/** „Anna (alle Karten)“ bzw. „Anna (Karten von Ben)“. */
function watcherText(w: { name: string; look: Look }, players: readonly { name: string }[], me: number): string {
  if (w.look === 'all') return `${w.name} (alle Karten)`;
  const whose = w.look === me ? 'deine Karten' : `Karten von ${players[w.look]?.name ?? '?'}`;
  return `${w.name} (${whose})`;
}

/** Kopfzeile: Alle am Tisch sehen, wer zuschaut und wessen Karten er sieht. */
export function WatchersNote({ info, players, me }: { info: WatchInfo; players: readonly { name: string }[]; me: number }) {
  const list = info.watchers ?? [];
  return (
    <span className={list.length ? 'watchers' : 'sr-only'} role="status">
      {list.length > 0 && `👁 ${list.length === 1 ? 'Schaut zu' : 'Schauen zu'}: ${list.map((w) => watcherText(w, players, me)).join(', ')}`}
    </span>
  );
}

/** Warteraum: wer zuschauen wird. */
export function LobbyWatchers({ info }: { info: WatchInfo }) {
  const list = info.watchers ?? [];
  return list.length ? <p className="small">Schaut nur zu: {list.map((w) => w.name).join(', ')}</p> : null;
}

/** Warteraum, wer den Tisch eröffnet hat: Zuschauer erlauben. */
export function WatchAllowed({ info, onChange }: { info: WatchInfo; onChange: (on: boolean) => void }) {
  return (
    <>
      <h3 className="sub">Zuschauer</h3>
      <label className="check">
        <input type="checkbox" checked={info.watchAllowed !== false} onChange={(e) => onChange(e.target.checked)} />
        Freunde dürfen zuschauen
      </label>
      <p className="small">Wer mit dem Code zuschaut, kann alle Karten sehen. Am Tisch steht für alle, wer zuschaut und wessen Karten er sieht.</p>
      <LobbyWatchers info={info} />
    </>
  );
}

/** Dasselbe im Zahnrad-Menü während des Spiels. */
export function WatchAllowedButton({ info, onChange }: { info: WatchInfo; onChange: (on: boolean) => void }) {
  const on = info.watchAllowed !== false;
  return <button onClick={() => onChange(!on)}>{on ? 'Zuschauer nicht mehr erlauben' : 'Zuschauer erlauben'}</button>;
}

/** Unten am Tisch, wenn man nur zuschaut: wessen Karten offen liegen. */
export function LookPicker({ table, look, onLook }: { table: Table; look: Look; onLook: (l: Look) => void }) {
  const out = sittersOf(table);
  return (
    <>
      <span>{look !== 'all' && out.includes(look) ? `Du schaust zu. ${table.session.players[look]!.name} setzt dieses Spiel aus.` : 'Du schaust zu.'}</span>
      <label className="look">
        Karten zeigen
        <select value={String(look)} onChange={(e) => onLook(e.target.value === 'all' ? 'all' : Number(e.target.value))}>
          <option value="all">von allen</option>
          {table.session.players.map((p, i) => (
            <option key={i} value={i}>
              nur von {p.name}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
