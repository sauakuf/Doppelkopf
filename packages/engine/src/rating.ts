import type { SessionState } from './session.js';
import type { GameResult } from './types.js';

/**
 * Ranglistenwert („Rangpunkte“). Jeder Spieler startet mit `RATING_START`; nach jedem Spiel ändert
 * `ratingChange` den Wert jedes Mitspielers. Wer stärkere Gegner schlägt oder selbst wenig Rangpunkte hat,
 * bekommt mehr dazu als jemand, der schwächere Gegner schlägt oder selbst schon viele hat.
 *
 * Die eigentliche Formel steckt allein in `ratingChange` und lässt sich dort austauschen; alles andere
 * (wer gegen wen spielt, Speichern, Diagramm) bleibt gleich.
 */
export const RATING_START = 120;

/** Was die Formel über ein Spiel aus Sicht eines Spielers weiß (Rangwerte vor dem Spiel). */
export interface RatingInput {
  /** Eigener Rangwert. */
  own: number;
  /** Rangwerte der Partner (leer im Solo und für den Armen ohne Partner). */
  partners: readonly number[];
  /** Rangwerte der Gegner (1 bis 3). */
  opponents: readonly number[];
  /** Hat die eigene Partei gewonnen? */
  won: boolean;
  /** Spielpunkte dieses Spielers aus dem Spiel (im Solo schon verdreifacht). */
  points: number;
  /** Spielt allein gegen drei (Solo, stille Hochzeit). */
  solo: boolean;
}

/** Stellschrauben der Platzhalterformel. */
export const RATING_TUNING = {
  /** Höchstens so viele Rangpunkte gewinnt oder verliert man in einem Spiel (Solist dreifach). */
  k: 6,
  /** So viele Rangpunkte Unterschied machen den Sieg zehnmal wahrscheinlicher (wie 400 bei Schach-Elo). */
  scale: 40,
};

const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : RATING_START);

/**
 * DIE FORMEL. Änderung des Rangwerts eines Spielers nach einem Spiel.
 *
 * Platzhalter nach Elo: erwartete Gewinnchance aus dem Abstand zum Durchschnitt der Gegner,
 * Änderung = k · (Ergebnis − Erwartung). Gleich starke Gegner: ±k/2. Ein Sieg gegen klar stärkere Gegner
 * bringt fast k, gegen klar schwächere fast nichts; verlieren kostet umgekehrt.
 * Der Solist zählt dreifach (wie bei den Spielpunkten), so bleibt die Summe aller Rangpunkte gleich.
 */
export function ratingChange(i: RatingInput): number {
  const { k, scale } = RATING_TUNING;
  const expected = 1 / (1 + 10 ** ((mean(i.opponents) - i.own) / scale));
  return k * ((i.won ? 1 : 0) - expected) * (i.solo ? 3 : 1);
}

/** Rangwerte je Spieler (Schlüssel siehe `ratingKey`). Fehlt ein Spieler, gilt `RATING_START`. */
export type Ratings = Record<string, number>;

/** Änderung eines Spielers durch ein Spiel. */
export interface RatingEntry {
  key: string;
  before: number;
  after: number;
  delta: number;
}

const round1 = (x: number) => Math.round(x * 10) / 10;

/** Schlüssel eines Teilnehmers: Menschen nach Namen, Computer nach Name und Stärke. */
export function ratingKey(p: { name: string; computer?: boolean; level?: string }): string {
  return p.computer ? `${p.name} (${p.level ?? 'mittel'})` : p.name;
}

/**
 * Wertet ein Spiel aus. `keys` sind die Spieler auf Sitz 0–3. Alle Änderungen rechnen mit den Werten vor
 * dem Spiel. Liefert nichts bei „kein Spiel“ (z. B. Schmeißen) oder ohne Sieger.
 */
export function rateGame(ratings: Readonly<Ratings>, keys: readonly string[], result: GameResult): RatingEntry[] {
  if (result.scoring === 'kein-spiel' || !result.winner || keys.length !== 4) return [];
  const r = keys.map((k) => ratings[k] ?? RATING_START);
  return keys.map((key, seat) => {
    const party = result.parties[seat];
    const others = [0, 1, 2, 3].filter((s) => s !== seat);
    const partners = others.filter((s) => result.parties[s] === party).map((s) => r[s]!);
    const opponents = others.filter((s) => result.parties[s] !== party).map((s) => r[s]!);
    const before = r[seat]!;
    const delta = round1(ratingChange({ own: before, partners, opponents, won: result.winner === party, points: result.scores[seat]!, solo: partners.length === 0 && opponents.length === 3 }));
    return { key, before, after: round1(before + delta), delta };
  });
}

/** Wendet Spieländerungen auf Rangwerte an (neues Objekt). */
export function applyRating(ratings: Readonly<Ratings>, entries: readonly RatingEntry[]): Ratings {
  const out = { ...ratings };
  for (const e of entries) out[e.key] = e.after;
  return out;
}

/**
 * Wertet alle Spiele einer Runde der Reihe nach aus. `keyOf` liefert den Schlüssel eines Teilnehmers
 * (Index in `session.players`), Standard `ratingKey`.
 */
export function rateSession(
  ratings: Readonly<Ratings>,
  session: SessionState,
  keyOf: (player: number) => string = (i) => ratingKey(session.players[i]!),
): { ratings: Ratings; games: RatingEntry[][] } {
  let cur: Ratings = { ...ratings };
  const games: RatingEntry[][] = [];
  for (const g of session.games) {
    const entries = rateGame(cur, g.seatPlayers.map(keyOf), g.report.result);
    cur = applyRating(cur, entries);
    games.push(entries);
  }
  return { ratings: cur, games };
}
