/**
 * Revanche mit denselben Karten (Hausregel, Standard aus), gemeinsam für alle Spiele außer Doppelkopf: Nach dem Spiel
 * bekommt jeder das Blatt, das eben sein rechter Nachbar hatte. Der Geber rückt wie immer eins weiter, die Vorhand hat
 * also wieder das Vorhand-Blatt. Am eigenen Gerät geht es sofort los, online müssen alle zustimmen, die mitgespielt haben.
 */
export interface RematchWishes {
  /** Online: Teilnehmer, die gerade eine Revanche möchten. */
  rematch?: number[];
  /** Das laufende Spiel ist eine Revanche. */
  again?: boolean;
  /** In dieser Partie gab es schon eine Revanche. */
  rematched?: boolean;
}

/** Tisch ohne die Wünsche und Merker des vorigen Spiels. */
export function fresh<T extends object>(t: T & RematchWishes): Omit<T & RematchWishes, 'rematch' | 'again'> & Pick<RematchWishes, 'rematched'> {
  const { rematch: _, again, ...rest } = t;
  return again ? { ...rest, rematched: true } : rest;
}

/** Jeder bekommt, was eben der Platz rechts von ihm hatte. */
export const passLeft = <T>(hands: readonly T[]): T[] => hands.map((_, i) => hands[(i + hands.length - 1) % hands.length]!);
