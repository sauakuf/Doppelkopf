import { leaveTable } from './leave-table';
import { useEffect, useState } from 'react';
import type { OnlineSession } from '../components/Online';
import { setErrorContext } from '../error-report';
import { onFigureChange, ownFigure } from '../profile-store';
import { onAccountChange } from '../account';
import { ownAccountTag } from '../table-accounts';
import { ensurePushFor, onPushChange, pushHello } from '../push';
import { CARD_GAMES, type CardGame } from './protocol';

/** Liegt die Seite oder App gerade im Hintergrund? */
export const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

/** Wohin ein Fehlerbericht gehört, solange der Online-Tisch offen ist. */
export function useOnlineErrorContext(code: string, role: string, game?: CardGame) {
  useEffect(() => {
    setErrorContext(`${game ? `${CARD_GAMES[game].name}: ` : ''}Online-Tisch ${code}, ${role}`);
    return () => setErrorContext('');
  }, [code, role, game]);
}

/** Neu zeichnen, sobald sich am Tisch oder am Raum etwas ändert (Karten, Verbindungen, Abstimmungen). */
export function useHostUpdates(core: { subscribe: (f: () => void) => () => void }, room: Extract<OnlineSession, { kind: 'host' }>['room']) {
  const [, setTick] = useState(0);
  useEffect(() => core.subscribe(() => setTick((n) => n + 1)), [core]);
  useEffect(() => room.onMeta(() => setTick((n) => n + 1)), [room]);
}

/**
 * Gastgeber am eigenen Gerät, gleich für alle Spiele: wer im Warteraum ist, Störungen der Verbindung,
 * eigene Benachrichtigungen und das Schließen des Tischs.
 */
export function useHostRoom(s: Extract<OnlineSession, { kind: 'host' }>, onLeave: () => void) {
  const [names, setNames] = useState<string[]>(s.room.names());
  const [netError, setNetError] = useState<string | null>(null);
  useOnlineErrorContext(s.code, 'Gastgeber', s.game);
  useEffect(() => {
    s.room.setHandlers({ lobby: setNames });
    setNames(s.room.names());
    s.endpoint.onError((t) => setNetError(t || null));
    // Nach einer kurzen Unterbrechung bekommen alle den letzten Stand noch einmal.
    s.endpoint.onResume?.(() => s.room.resend());
  }, [s]);
  // Benachrichtigungen für den Gastgeber selbst: eingeschaltet? Seite im Hintergrund?
  useEffect(() => {
    const sync = () => s.room.setSelf({ push: undefined, nudge: undefined, ...pushHello(s.cfg.serverUrl), away: hidden() });
    sync();
    void ensurePushFor(s.cfg.serverUrl);
    document.addEventListener('visibilitychange', sync);
    const off = onPushChange(sync);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      off();
    };
  }, [s]);
  useEffect(() => {
    const tell = () => s.room.setOwnFigure(ownFigure());
    tell();
    return onFigureChange(tell);
  }, [s]);
  useEffect(() => {
    const tell = () => s.room.setOwnTag(ownAccountTag());
    tell();
    return onAccountChange(tell);
  }, [s]);
  const leave = () => {
    leaveTable(s);
    onLeave();
  };
  return { names, netError, leave };
}
