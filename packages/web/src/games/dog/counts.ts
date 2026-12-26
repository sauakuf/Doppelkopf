/** Was am Dog-Brett je Platz mitgezählt wird, für die Statistik und die Erfolge. Ein neues Spiel fängt bei null an. */
import { type DogState, type LogEntry, HOME, inGoal, partnerOf, startOf, toStart, trackLength } from './engine';

export type Counts = Readonly<Record<string, number>>;

/** So nah vor dem eigenen Start tut es besonders weh, heimgeschickt zu werden. */
const NEARLY_HOME = 4;

/** Zähler nach einem Zug. `before` ist der Stand davor, `e` der Eintrag dazu in der Liste. */
export function countMove(before: DogState, e: LogEntry): Counts[] | undefined {
  if (!before.counts || !('seat' in e)) return before.counts;
  const n = before.players.length;
  const L = trackLength(n);
  const next = before.counts.map((c): Record<string, number> => ({ ...c }));
  const add = (seat: number, key: string, by = 1) => by && (next[seat]![key] = (next[seat]![key] ?? 0) + by);
  const max = (seat: number, key: string, to: number) => to && (next[seat]![key] = Math.max(next[seat]![key] ?? 0, to));
  const { seat } = e;
  // Ohne Partner darf man eine Karte tauschen und noch einmal schauen: Das zählt erst, wenn dann wieder nichts geht.
  if (e.type !== 'play') {
    if (e.type === 'fold' || !e.drew) add(seat, 'blockiert');
    return next;
  }
  add(seat, 'zuege');
  if (e.swap) add(seat, 'tausch');
  const partner = partnerOf(before, seat);
  const foes = e.hit.filter((r) => r.seat !== seat && r.seat !== partner).length;
  add(seat, 'geschlagen', foes);
  add(seat, 'eigene', e.hit.length - foes);
  max(seat, 'maxSchlag', foes);
  if (e.rank === '7') max(seat, 'maxSieben', foes);
  for (const r of e.hit) {
    add(r.seat, 'heim');
    const at = before.pawns[r.seat]![r.pawn]!;
    if (at !== HOME && !inGoal(at, n) && toStart(at, r.seat, n) <= NEARLY_HOME) add(r.seat, 'knappHeim');
  }
  for (const h of e.hops) {
    // Rückwärts über den eigenen Start: Danach fehlen nur noch wenige Felder bis ins Ziel statt einer ganzen Runde.
    if (h.by < 0 && (h.from - startOf(h.seat, n) + L) % L < -h.by) add(seat, 'rueckwaerts');
    if (h.seat !== seat && inGoal(h.to, n) && !inGoal(h.from, n)) add(seat, 'geholfen');
  }
  return next;
}
