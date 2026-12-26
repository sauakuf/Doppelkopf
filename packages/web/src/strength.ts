/**
 * Einschätzung der eigenen Spielstärke beim Doppelkopf auf der Skala der Computerstufen. Grundlage ist die Genauigkeit
 * je Spiel (`accuracyLog`), nicht der Punktestand: Punkte hängen so stark vom Blatt ab, dass man für dieselbe Aussage
 * ein Vielfaches an Spielen bräuchte (Messung: `scripts/strength-games.ts`, Zahlen im README).
 */
import type { BotLevel } from '@doppelkopf/engine';
import { type AccuracyEntry, accuracyLog } from './accuracy';
import { savedStore } from './storage';

/** Von schwach nach stark. „darunter“: schlechter als zufällig gelegte Karten. */
export const STRENGTHS = ['darunter', 'random', 'leicht', 'mittel', 'schwer', 'profi', 'gott'] as const satisfies readonly (BotLevel | 'darunter')[];
export type Strength = (typeof STRENGTHS)[number];

/** So viele gewertete Spiele braucht es mindestens. */
export const GAMES_NEEDED = 50;
/** Ältere Spiele zählen nicht mehr, damit die Einschätzung mitwächst. */
export const GAMES_USED = 200;
/** So viele neue Spiele, bis man sich noch einmal einschätzen kann. */
export const GAMES_AGAIN = 20;

/** Messwert je Stufe: Spielpunkte, die ihre Karten je Spiel schlechter sind als die vom Meister. */
export const LOST_BY_LEVEL: Readonly<Record<'random' | 'leicht' | 'mittel' | 'schwer' | 'profi', number>> = { random: 5, leicht: 3, mittel: 1, schwer: 0.7, profi: 0.2 };

/** Kleinste Streuung je Spiel, mit der gerechnet wird: Wer kaum schwankt, soll nicht übertrieben sicher eingestuft werden. */
const MIN_SPREAD = 0.3;
/** Der angezeigte Bereich enthält den wahren Wert in 9 von 10 Fällen. */
const Z = 1.645;

const REFS = (Object.entries(LOST_BY_LEVEL) as [Strength, number][]).map(([level, lost]) => ({ place: STRENGTHS.indexOf(level), lost }));

/** Stelle auf der Skala (0 = „darunter“ … 6 = „gott“), zwischen den Messwerten und darüber hinaus geradlinig. */
export function placeOf(lost: number): number {
  // Das Stück zwischen zwei Stufen, in dem der Wert liegt; am Rand das äußerste.
  const inner = REFS.slice(1, -1).filter((r) => lost < r.lost).length;
  const [a, b] = [REFS[inner]!, REFS[inner + 1]!];
  return Math.min(STRENGTHS.length - 1, Math.max(0, a.place + (a.lost - lost) / (a.lost - b.lost)));
}
const levelAt = (place: number): Strength => STRENGTHS[Math.round(place)]!;

export interface Estimate {
  level: Strength;
  /** Stelle auf der Skala mit dem Bereich, in dem der wahre Wert vermutlich liegt. */
  place: number;
  low: number;
  high: number;
  /** Spielpunkte je Spiel schlechter als der Meister. */
  lost: number;
  games: number;
}

/** Einschätzung aus den jüngsten Spielen, null bei zu wenigen. */
export function estimate(log: readonly Pick<AccuracyEntry, 'lost'>[]): Estimate | null {
  const used = log.slice(-GAMES_USED).map((e) => e.lost);
  const n = used.length;
  if (n < GAMES_NEEDED) return null;
  const lost = used.reduce((a, x) => a + x, 0) / n;
  const spread = Math.max(MIN_SPREAD, Math.sqrt(used.reduce((a, x) => a + (x - lost) ** 2, 0) / (n - 1)));
  const error = (Z * spread) / Math.sqrt(n);
  const place = placeOf(lost);
  return { level: levelAt(place), place, low: placeOf(lost + error), high: placeOf(lost - error), lost, games: n };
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
    ? (raw as Rated[]).filter((r) => r && isStrength(r.guess) && isStrength(r.level) && [r.at, r.place, r.low, r.high, r.lost, r.games].every(Number.isFinite)).slice(-20)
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
