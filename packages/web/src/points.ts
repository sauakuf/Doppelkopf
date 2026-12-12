import { roundPoints } from '@doppelkopf/engine';

/**
 * Punktestand zur Anzeige: mit Vorzeichen, ganze Zahlen ohne Nachkommastellen, Bruchteile
 * (Pflichtsolo-Ausgleich) mit höchstens zwei Stellen und deutschem Komma. Fängt auch alte
 * gespeicherte Stände mit Gleitkommaresten ab (3.0000000000000004 → +3).
 */
export function formatPoints(n: number): string {
  const r = roundPoints(n);
  const t = String(Math.abs(r)).replace('.', ',');
  return r > 0 ? `+${t}` : r < 0 ? `-${t}` : '0';
}
