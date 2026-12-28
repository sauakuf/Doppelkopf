/** Zuschauer am Online-Tisch: wer zuschaut (für alle sichtbar), erlauben oder nicht, und wessen Karten man sieht. */
import { type ReactNode, useContext } from 'react';
import { LobbyModeCtx } from './LobbyMode';
import type { Look, WatchInfo } from '../net/protocol';
import type { HostRoom } from '../net/room';
import type { ClientStatus } from '../net/useClientGame';
import type { OnlineSession } from './Online';
import { Check, Select } from './Field';

/** „Anna (alle Karten)“ bzw. „Anna (Karten von Ben)“. */
function watcherText(w: { name: string; look: Look }, players: readonly { name: string }[], me: number): string {
  if (w.look === 'all') return `${w.name} (alle Karten)`;
  const whose = w.look === me ? 'deine Karten' : `Karten von ${players[w.look]?.name ?? '?'}`;
  return `${w.name} (${whose})`;
}

/** Kopfzeile: Alle am Tisch sehen, wer zuschaut und wessen Karten er sieht (`openOnly`: nur, was ohnehin alle sehen, wie bei Bauernskat). */
export function WatchersNote({ info, players, me, openOnly = false }: { info: WatchInfo; players: readonly { name: string }[]; me: number; openOnly?: boolean }) {
  const list = info.watchers ?? [];
  return (
    <span className={list.length ? 'watchers' : 'sr-only'} role="status">
      {list.length > 0 && `👁 ${list.length === 1 ? 'Schaut zu' : 'Schauen zu'}: ${list.map((w) => (openOnly ? w.name : watcherText(w, players, me))).join(', ')}`}
    </span>
  );
}

/** Warteraum: wer zuschauen wird. */
export function LobbyWatchers({ info }: { info: WatchInfo }) {
  const list = info.watchers ?? [];
  return list.length ? <p className="small">Schaut nur zu: {list.map((w) => w.name).join(', ')}</p> : null;
}

/** Warteraum, wer den Tisch eröffnet hat: Zuschauer erlauben. */
export function WatchAllowed({ info, openOnly = false, onChange }: { info: WatchInfo; openOnly?: boolean; onChange: (on: boolean) => void }) {
  if (useContext(LobbyModeCtx)) return null;
  return (
    <>
      <h3 className="sub">Zuschauer</h3>
      <Check checked={info.watchAllowed !== false} onChange={onChange}>
        Freunde dürfen zuschauen
      </Check>
      <p className="small">{openOnly ? 'Wer mit dem Code zuschaut, sieht nur, was auch ihr beide seht. Am Tisch steht, wer zuschaut.' : 'Wer mit dem Code zuschaut, kann alle Karten sehen. Am Tisch steht für alle, wer zuschaut und wessen Karten er sieht.'}</p>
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
      <span>{look !== 'all' && out.includes(look) ? `Du schaust zu. ${players[look]!.name} setzt diesmal aus.` : 'Du schaust zu.'}</span>
      <label className="look">
        Karten zeigen
        <Select value={look} options={[['all', 'von allen'], ...players.map((p, i) => [i, `nur von ${p.name}`] as const)]} onChange={onLook} />
      </label>
    </>
  );
}

/** Alles zum Zuschauen für einen Online-Tisch (alle Spiele neben Doppelkopf). */
export interface WatchProps {
  info: WatchInfo;
  /** Punkt im Zahnrad-Menü für den, der den Tisch eröffnet hat. */
  menu?: ReactNode;
  /** Nur Zuschauer: wessen Karten offen liegen, und die Auswahl dazu. */
  look?: Look;
  lookPicker?: ReactNode;
}

/** Beim Gastgeber am eigenen Gerät. */
export function hostWatch(room: HostRoom): WatchProps {
  const info = room.watchInfo();
  return { info, menu: <WatchAllowedButton info={info} onChange={(on) => room.setWatchAllowed(on)} /> };
}

/** Bei Mitspielern und Zuschauern. */
export function clientWatch(s: Extract<OnlineSession, { kind: 'client' }>, st: ClientStatus & { player: number }, players: readonly { name: string }[], /** Wer in diesem Spiel aussetzt. */ out: readonly number[] = []): WatchProps {
  const info = st.watch;
  if (st.player >= 0) return { info, menu: (s.secret || st.secret) && st.player === 0 && <WatchAllowedButton info={info} onChange={(on) => s.link.send({ t: 'watching', on })} /> };
  const look = st.look ?? 'all';
  const onLook = (l: Look) => {
    if (s.watch) s.watch.look = l;
    s.link.send({ t: 'look', look: l });
  };
  return { info, look, lookPicker: <LookPicker players={players} out={out} look={look} onLook={onLook} /> };
}

/** Wer unten am Tisch sitzt: man selbst, bei Zuschauern (`me` -1) der, dem sie zusehen. */
export const bottomOf = (me: number, look: Look | undefined, players: number): number => (me >= 0 ? me : typeof look === 'number' && look < players ? look : 0);

/** Liegt die Hand von `seat` für diesen Zuschauer offen? */
export const isOpenFor = (look: Look | undefined, seat: number): boolean => look === 'all' || look === seat;
