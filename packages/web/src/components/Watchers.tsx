/** Zuschauer am Online-Tisch: wer zuschaut (für alle sichtbar), erlauben oder nicht, und wessen Karten man sieht. */
import { useContext } from 'react';
import { LobbyModeCtx } from './LobbyMode';
import type { Look, WatchInfo } from '../net/protocol';
import { Check, Select } from './Field';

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
  if (useContext(LobbyModeCtx)) return null;
  return (
    <>
      <h3 className="sub">Zuschauer</h3>
      <Check checked={info.watchAllowed !== false} onChange={onChange}>
        Freunde dürfen zuschauen
      </Check>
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

/** Unten am Tisch, wenn man nur zuschaut: wessen Karten offen liegen. `out`: wer in diesem Spiel aussetzt. */
export function LookPicker({ players, out, look, onLook }: { players: readonly { name: string }[]; out: readonly number[]; look: Look; onLook: (l: Look) => void }) {
  return (
    <>
      <span>{look !== 'all' && out.includes(look) ? `Du schaust zu. ${players[look]!.name} setzt dieses Spiel aus.` : 'Du schaust zu.'}</span>
      <label className="look">
        Karten zeigen
        <Select value={look} options={[['all', 'von allen'], ...players.map((p, i) => [i, `nur von ${p.name}`] as const)]} onChange={onLook} />
      </label>
    </>
  );
}
