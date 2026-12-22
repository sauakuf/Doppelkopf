/** Rechnung hinter den Reglern der Gewinngrenze (Skat zu fünft): Augen, Siegchance und Punkte je Spiel hängen zusammen. */
import { WIN_AT_RANGE } from '@doppelkopf/skat-engine';
import { EYES_DATA } from './win-limit-data';

export type LimitKind = keyof typeof WIN_AT_RANGE;

/** Anteil gewonnener Spiele in Prozent, wenn man ab `limit` Augen gewinnt. */
export function winChance(kind: keyof typeof EYES_DATA, limit: number): number {
  const { games } = EYES_DATA[kind];
  const all = games.reduce((a, b) => a + b, 0);
  return (100 * games.slice(limit).reduce((a, b) => a + b, 0)) / all;
}

/** Punkte je Spiel für den Alleinspieler: Spielwert, verloren doppelt negativ; mit Seeger-Fabian dazu ±50. */
export function pointsPerGame(kind: keyof typeof EYES_DATA, limit: number, seeger = true): number {
  const { games, values } = EYES_DATA[kind];
  const bonus = seeger ? 50 : 0;
  let sum = 0;
  let all = 0;
  games.forEach((n, eyes) => {
    all += n;
    sum += eyes >= limit ? values[eyes]! + n * bonus : -2 * values[eyes]! - n * bonus;
  });
  return sum / all;
}

/**
 * Grenze, deren Kennzahl dem gewünschten Wert am nächsten kommt. Beide Kennzahlen fallen mit steigender Grenze.
 * Kommt dieselbe Grenze heraus, obwohl am Regler gezogen wurde, geht es ein Auge weiter, damit er nicht hängt.
 */
export function limitFor(kind: LimitKind, value: number, now: number, measure: (limit: number) => number): number {
  const { min, max } = WIN_AT_RANGE[kind];
  let best = min;
  for (let l = min; l <= max; l++) if (Math.abs(measure(l) - value) < Math.abs(measure(best) - value)) best = l;
  const shown = Math.round(measure(now));
  if (best === now && value !== shown) best += value > shown ? -1 : 1;
  return Math.min(max, Math.max(min, best));
}

/** Balken der Verteilung: je `width` Augen (1–5, 6–10 …) der Anteil verlorener und gewonnener Spiele in Prozent. */
export function eyesBars(kind: keyof typeof EYES_DATA, limit: number, width = 5): { lost: number; won: number }[] {
  const { games } = EYES_DATA[kind];
  const all = games.reduce((a, b) => a + b, 0);
  const bars = Array.from({ length: (games.length - 1) / width }, () => ({ lost: 0, won: 0 }));
  games.forEach((n, eyes) => (bars[Math.max(0, Math.ceil(eyes / width) - 1)]![eyes >= limit ? 'won' : 'lost'] += (100 * n) / all));
  return bars;
}
