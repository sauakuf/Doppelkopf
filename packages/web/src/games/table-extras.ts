/** Was der Gastgeber für jeden Online-Tisch außer den Spielregeln einstellt: Zeitlimit je Zug und Tipps. Ohne React. */

/** Zeitlimit je Zug in Sekunden (0 = aus), gleich für alle Spiele. */
export const MOVE_TIMES: readonly number[] = [0, 30, 60, 120];
export const sanitizeMoveTime = (x: unknown): number => (MOVE_TIMES.includes(x as number) ? (x as number) : 0);

/** Steht so am Tisch; was aus ist, fehlt. */
export interface TableExtras {
  /** Sekunden je Zug, danach zieht der Computer. */
  moveTime?: number;
  /** Knopf „💡 Tipp“ für alle erlaubt. */
  tips?: boolean;
}

/** Aus der Startnachricht oder den Hausregeln eines Stammtischs. Tipps gelten außer bei Doppelkopf immer für alle. */
export function extrasFrom(s: { moveTime?: number; tips?: readonly unknown[] }): TableExtras {
  const moveTime = sanitizeMoveTime(s.moveTime);
  return { ...(moveTime ? { moveTime } : {}), ...(s.tips?.length ? { tips: true } : {}) };
}

/** Felder für die Startnachricht. */
export const extrasMessage = (x: TableExtras): { moveTime: number; tips: number[] } => ({ moveTime: x.moveTime ?? 0, tips: x.tips ? [0] : [] });

/** Sekunden, die der Mensch am Zug hat: nur mit mindestens zwei Menschen am Tisch (0 = kein Limit). */
export const moveLimit = (t: TableExtras, players: readonly { computer: boolean }[]): number => (players.filter((p) => !p.computer).length < 2 ? 0 : sanitizeMoveTime(t.moveTime));

/** `t` mit genau diesen Einstellungen. */
export const withExtras = <T extends object>(t: T, x: TableExtras): T & TableExtras => ({ ...t, ...extrasFrom({ moveTime: x.moveTime, tips: x.tips ? [0] : [] }) });
