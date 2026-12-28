import type { OnlineSession } from '../components/Online';

let leaving: (() => void) | null = null;
/** Meldet, bevor man den Online-Tisch von sich aus verlässt (nicht, wenn die Verbindung abreißt). Liefert eine Abmeldung. */
export function onLeaving(f: () => void): () => void {
  leaving = f;
  return () => {
    if (leaving === f) leaving = null;
  };
}

/** Online-Tisch verlassen: Als Gastgeber endet er für alle, sonst erfahren die anderen, dass man gegangen ist. */
export function leaveTable(s: OnlineSession): void {
  leaving?.();
  if (s.kind === 'host') {
    s.room.kickAll('Der Gastgeber hat den Tisch geschlossen.');
    s.endpoint.close();
  } else {
    s.link.send({ t: 'leave' });
    s.link.close();
  }
}
