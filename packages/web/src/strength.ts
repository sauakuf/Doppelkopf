/**
 * Einschätzung der eigenen Spielstärke beim Doppelkopf auf der Skala der Computerstufen. Grundlage sind die eigenen Karten
 * im Vergleich zum Meister (`accuracyLog`): wie viele so gut waren und was die anderen gekostet haben. Nicht der Punktestand: Punkte hängen so stark vom Blatt ab, dass für dieselbe Aussage
 * Hunderte bis Tausende Spiele nötig wären (Messung im README, Werkzeuge `scripts/strength-games.ts` und `accuracy-refs.ts`).
 */
import type { BotLevel } from '@doppelkopf/engine';
import { type AccuracyEntry, REFERENCES, accuracyLog, goodChoices } from './accuracy';
import { savedStore } from './storage';

/** Von schwach nach stark. „darunter“: schlechter als zufällig gelegte Karten. */
export const STRENGTHS = ['darunter', 'random', 'leicht', 'mittel', 'schwer', 'profi', 'gott'] as const satisfies readonly (BotLevel | 'darunter')[];
export type Strength = (typeof STRENGTHS)[number];

/** Ab so vielen gewerteten Spielen gibt es eine Einschätzung, anfangs mit breitem Bereich. Mehr als eine Stufe daneben liegt sie schon hier fast nie. */
export const GAMES_NEEDED = 10;
/** Ältere Spiele zählen nicht mehr, damit die Einschätzung mitwächst. */
export const GAMES_USED = 200;
/** So viele neue Spiele, bis man sich noch einmal einschätzen kann. */
export const GAMES_AGAIN = 20;

/** Höher misst die Genauigkeit nicht. „Halbgott“ kennt alle Karten und legt deshalb oft anders als der Meister (nur rund 67 %). */
export const TOP_MEASURED = STRENGTHS.indexOf('profi');

/** Ein verlorener Spielpunkt je Spiel zählt so viel wie 10 % der Karten. Mehr Gewicht trennt die Stufen schlechter, ohne sagt der Wert weniger über die Punkte (README). */
const LOST_WEIGHT = 0.1;
/** Wert eines Spiels oder einer Stufe: Anteil der Karten so gut wie der Meister, abzüglich dessen, was die anderen gekostet haben. */
export const skill = (share: number, lost: number): number => share - LOST_WEIGHT * lost;

/** Kleinste Streuung je Spiel, mit der gerechnet wird: Wer kaum schwankt, soll nicht übertrieben sicher eingestuft werden. */
const MIN_SPREAD = 0.05;
/** Der angezeigte Bereich enthält den wahren Wert in 9 von 10 Fällen, bei wenigen Spielen etwas breiter (nachgerechnet ab 10 Spielen). */
const width = (n: number): number => (1.645 * (1 + 1 / n)) / Math.sqrt(n);

/** Werte der Stufen, von schwach nach stark. „random“ wie `REFERENCES` gemessen. */
const REFS = [{ level: 'random' as Strength, share: 0.497, loss: 2.53 }, ...REFERENCES.map((r) => ({ ...r, level: r.level as Strength }))]
  .map(({ level, share, loss }) => ({ place: STRENGTHS.indexOf(level), value: skill(share, loss) }))
  .sort((a, b) => a.place - b.place);

/** Stelle auf der Skala (0 = „darunter“ … 5 = „profi“), zwischen den Messwerten und darunter geradlinig. */
export function placeOf(value: number): number {
  // Das Stück zwischen zwei Stufen, in dem der Wert liegt; am Rand das äußerste.
  const inner = REFS.slice(1, -1).filter((r) => value > r.value).length;
  const [a, b] = [REFS[inner]!, REFS[inner + 1]!];
  return Math.min(TOP_MEASURED, Math.max(0, a.place + (value - a.value) / (b.value - a.value)));
}

export interface Estimate {
  level: Strength;
  /** Stelle auf der Skala mit dem Bereich, in dem der wahre Wert vermutlich liegt. */
  place: number;
  low: number;
  high: number;
  /** Anteil der Karten mit Wahl so gut wie der Meister, im Schnitt der Spiele. */
  share: number;
  /** Spielpunkte je Spiel schlechter als der Meister. */
  lost: number;
  games: number;
}

type Entry = Pick<AccuracyEntry, 'good' | 'cards' | 'choices' | 'lost'>;
const mean = (xs: readonly number[]): number => xs.reduce((a, x) => a + x, 0) / xs.length;
/** Spiele, in denen es etwas zu entscheiden gab. */
const usable = <T extends Entry>(log: readonly T[]): T[] => log.filter((e) => e.choices > 0);

/** Einschätzung aus den jüngsten Spielen, null bei zu wenigen. */
export function estimate(log: readonly Entry[]): Estimate | null {
  const used = usable(log).slice(-GAMES_USED);
  const n = used.length;
  if (n < GAMES_NEEDED) return null;
  const share = mean(used.map((e) => goodChoices(e) / e.choices));
  const lost = mean(used.map((e) => e.lost));
  const value = skill(share, lost);
  const spread = Math.max(MIN_SPREAD, Math.sqrt(used.reduce((a, e) => a + (skill(goodChoices(e) / e.choices, e.lost) - value) ** 2, 0) / (n - 1)));
  const error = width(n) * spread;
  const place = placeOf(value);
  return { level: STRENGTHS[Math.round(place)]!, place, low: placeOf(value - error), high: placeOf(value + error), share, lost, games: n };
}

export const levelsBetween = (e: Pick<Estimate, 'low' | 'high'>): Strength[] => STRENGTHS.slice(Math.round(e.low), Math.round(e.high) + 1);

/** Eine Selbsteinschätzung mit dem Ergebnis von damals (ohne `lost`, das fehlt in älteren Einträgen). */
export interface Rated extends Omit<Estimate, 'lost'> {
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
  /** `now`: Stand mit allen Spielen bis heute. `wait`: so viele Spiele fehlen bis zur nächsten Selbsteinschätzung. */
  | { kind: 'fertig'; rated: Rated; now: Estimate; wait: number };

export function strengthState(log: readonly AccuracyEntry[] = accuracyLog(), rated: readonly Rated[] = ratedStore.get()): StrengthState {
  const now = estimate(log);
  if (!now) return { kind: 'zu-wenig', games: usable(log).length };
  const last = rated.at(-1);
  if (!last) return { kind: 'bereit' };
  return { kind: 'fertig', rated: last, now, wait: Math.max(0, GAMES_AGAIN - log.filter((e) => e.at > last.at).length) };
}

/** Selbsteinschätzung festhalten und mit den Spielen vergleichen. */
export function rate(guess: Strength, log: readonly AccuracyEntry[] = accuracyLog(), now = Date.now()): Rated | null {
  const e = estimate(log);
  if (!e) return null;
  const { lost: _, ...rest } = e;
  const rated = { ...rest, at: now, guess };
  ratedStore.set([...ratedStore.get(), rated]);
  return rated;
}
