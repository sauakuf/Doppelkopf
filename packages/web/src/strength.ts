/**
 * Einschätzung der eigenen Spielstärke beim Doppelkopf auf der Skala der Computerstufen. Grundlage ist die Genauigkeit
 * je Spiel (`accuracyLog`), nicht der Punktestand: Punkte hängen so stark vom Blatt ab, dass für dieselbe Aussage
 * Hunderte bis Tausende Spiele nötig wären (Messung im README, Werkzeuge `scripts/strength-games.ts` und `accuracy-refs.ts`).
 */
import type { BotLevel } from '@doppelkopf/engine';
import { type AccuracyEntry, REFERENCES, accuracyLog, goodChoices } from './accuracy';
import { savedStore } from './storage';

/** Von schwach nach stark. „darunter“: schlechter als zufällig gelegte Karten. */
export const STRENGTHS = ['darunter', 'random', 'leicht', 'mittel', 'schwer', 'profi', 'gott'] as const satisfies readonly (BotLevel | 'darunter')[];
export type Strength = (typeof STRENGTHS)[number];

/** So viele gewertete Spiele braucht es mindestens: Damit liegt man praktisch nie mehr als eine Stufe daneben. */
export const GAMES_NEEDED = 30;
/** Ältere Spiele zählen nicht mehr, damit die Einschätzung mitwächst. */
export const GAMES_USED = 200;
/** So viele neue Spiele, bis man sich noch einmal einschätzen kann. */
export const GAMES_AGAIN = 20;

/** Höher misst die Genauigkeit nicht. „Halbgott“ kennt alle Karten und legt deshalb oft anders als der Meister (nur rund 67 %). */
export const TOP_MEASURED = STRENGTHS.indexOf('profi');

/** Kleinste Streuung je Spiel, mit der gerechnet wird: Wer kaum schwankt, soll nicht übertrieben sicher eingestuft werden. */
const MIN_SPREAD = 0.05;
/** Der angezeigte Bereich enthält den wahren Wert in 9 von 10 Fällen. */
const Z = 1.645;

/** Anteil der Karten mit Wahl so gut wie der Meister, von schwach nach stark. „random“ aus 152 Spielen mit `accuracy-refs.ts`. */
const REFS = [{ level: 'random' as Strength, share: 0.5 }, ...REFERENCES.map(({ level, share }) => ({ level: level as Strength, share }))]
  .map(({ level, share }) => ({ place: STRENGTHS.indexOf(level), share }))
  .sort((a, b) => a.place - b.place);

/** Stelle auf der Skala (0 = „darunter“ … 5 = „profi“), zwischen den Messwerten und darunter geradlinig. */
export function placeOf(share: number): number {
  // Das Stück zwischen zwei Stufen, in dem der Wert liegt; am Rand das äußerste.
  const inner = REFS.slice(1, -1).filter((r) => share > r.share).length;
  const [a, b] = [REFS[inner]!, REFS[inner + 1]!];
  return Math.min(TOP_MEASURED, Math.max(0, a.place + (share - a.share) / (b.share - a.share)));
}

export interface Estimate {
  level: Strength;
  /** Stelle auf der Skala mit dem Bereich, in dem der wahre Wert vermutlich liegt. */
  place: number;
  low: number;
  high: number;
  /** Anteil der Karten mit Wahl so gut wie der Meister, im Schnitt der Spiele. */
  share: number;
  games: number;
}

/** Einschätzung aus den jüngsten Spielen, null bei zu wenigen. */
export function estimate(log: readonly Pick<AccuracyEntry, 'good' | 'cards' | 'choices'>[]): Estimate | null {
  const used = log.slice(-GAMES_USED).flatMap((e) => (e.choices ? goodChoices(e) / e.choices : []));
  const n = used.length;
  if (n < GAMES_NEEDED) return null;
  const share = used.reduce((a, x) => a + x, 0) / n;
  const spread = Math.max(MIN_SPREAD, Math.sqrt(used.reduce((a, x) => a + (x - share) ** 2, 0) / (n - 1)));
  const error = (Z * spread) / Math.sqrt(n);
  const place = placeOf(share);
  return { level: STRENGTHS[Math.round(place)]!, place, low: placeOf(share - error), high: placeOf(share + error), share, games: n };
}

export const levelsBetween = (e: Estimate): Strength[] => STRENGTHS.slice(Math.round(e.low), Math.round(e.high) + 1);

/** Eine Selbsteinschätzung mit dem Ergebnis von damals. */
export interface Rated extends Estimate {
  at: number;
  guess: Strength;
}

const isStrength = (x: unknown): x is Strength => (STRENGTHS as readonly unknown[]).includes(x);
/** Bisherige Einschätzungen auf diesem Gerät, die neueste zuletzt. */
export const ratedStore = savedStore<Rated[]>('doppelkopf.einschaetzung.v1', (raw) =>
  Array.isArray(raw)
    ? (raw as Rated[]).filter((r) => r && isStrength(r.guess) && isStrength(r.level) && [r.at, r.place, r.low, r.high, r.share, r.games].every(Number.isFinite)).slice(-20)
    : [],
);

export type StrengthState =
  | { kind: 'zu-wenig'; games: number }
  /** Bereit für die Selbsteinschätzung. */
  | { kind: 'bereit' }
  /** `wait`: so viele Spiele fehlen bis zur nächsten Einschätzung. */
  | { kind: 'fertig'; rated: Rated; wait: number };

export function strengthState(log: readonly AccuracyEntry[] = accuracyLog(), rated: readonly Rated[] = ratedStore.get()): StrengthState {
  const last = rated.at(-1);
  if (last) return { kind: 'fertig', rated: last, wait: Math.max(0, GAMES_AGAIN - log.filter((e) => e.at > last.at).length) };
  return log.length < GAMES_NEEDED ? { kind: 'zu-wenig', games: log.length } : { kind: 'bereit' };
}

/** Selbsteinschätzung festhalten und mit den Spielen vergleichen. */
export function rate(guess: Strength, log: readonly AccuracyEntry[] = accuracyLog(), now = Date.now()): Rated | null {
  const e = estimate(log);
  if (!e) return null;
  const rated = { ...e, at: now, guess };
  ratedStore.set([...ratedStore.get(), rated]);
  return rated;
}
