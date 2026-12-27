import type { OnlineSession } from '../components/Online';

/** Online-Tisch verlassen: Als Gastgeber endet er für alle, sonst erfahren die anderen, dass man gegangen ist. */
export function leaveTable(s: OnlineSession): void {
  if (s.kind === 'host') {
    s.room.kickAll('Der Gastgeber hat den Tisch geschlossen.');
    s.endpoint.close();
  } else {
    s.link.send({ t: 'leave' });
    s.link.close();
  }
}
