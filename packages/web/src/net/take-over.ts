/** Einsteigen an einem laufenden Tisch: was vom Zug des Computers bleibt, dessen Platz ein Mensch übernimmt. */

/** Ein Platz am Tisch, wie ihn der Raum für Einsteiger kennt. */
export interface SeatInfo {
  name: string;
  /** Hier spielt ein Computer auf eigene Rechnung (nicht vertretungsweise für einen Menschen). */
  computer: boolean;
  /** Der Platz eines Menschen ohne Verbindung, für den gerade ein Computer zieht: Auch ihn kann jemand übernehmen. */
  vacant?: boolean;
  /** Steigt hier jetzt jemand ein, beginnt das Ansagen ab diesem Platz neu. */
  again?: boolean;
}

interface Acted {
  type: string;
  seat: number;
}

/** Hat dieser Sitz im laufenden Spiel schon etwas gemacht? */
export const hasActed = (actions: readonly Acted[], seat: number): boolean => actions.some((a) => a.seat === seat);

/**
 * Bis wohin das Spiel zurückgeht, damit der neue Spieler auf `seat` selbst ansagt: bis vor die erste Meldung des
 * Computers. Was danach kam, fällt weg; wer nach ihm schon dran war, sagt noch einmal an. Das geht nur, solange kein
 * Mensch etwas anderes getan hat als anzusagen (`bidding`: Aktionen der Ansagephase). Sonst null: Der Platz geht
 * über, wie er steht.
 */
export function rewindTo(actions: readonly Acted[], seat: number, isHuman: (seat: number) => boolean, bidding: readonly string[]): number | null {
  const first = actions.findIndex((a) => a.seat === seat);
  if (first < 0 || actions.some((a) => isHuman(a.seat) && !bidding.includes(a.type))) return null;
  return first;
}
