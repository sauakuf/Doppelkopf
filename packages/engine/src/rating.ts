import type { SessionState } from './session.js';

/**
 * Ranglistenwert („Rangpunkte“). Jeder Spieler startet mit `RATING_START`; nach jedem beendeten Spiel
 * ändert `ratingChange` den Wert jedes Mitspielers. Ein Spiel ist dabei die ganze Spielrunde am Tisch
 * (z. B. 16 Runden, im Code `SessionState`), gleich wie viele Runden sie hatte. Wer stärkere Gegner schlägt oder selbst wenig Rangpunkte hat,
 * bekommt mehr dazu als jemand, der schwächere Gegner schlägt oder selbst schon viele hat.
 *
 * Die eigentliche Formel steckt allein in `ratingChange` und lässt sich dort austauschen; alles andere
 * (wer gegen wen spielt, Speichern, Diagramm) bleibt gleich.
 */
export const RATING_START = 120;

/**
 * Was die Formel über ein beendetes Spiel (eine ganze Spielrunde, z. B. 16 Runden) aus Sicht eines
 * Spielers weiß. Rangwerte vor dem Spiel; Punkte sind die Endstände.
 */
export interface RatingInput {
  /** Eigener Rangwert. */
  own: number;
  /** Eigener Endstand. */
  points: number;
  /** Die anderen Spieler am Tisch (3 bis 6): Rangwert und Endstand. */
  others: readonly { rating: number; points: number }[];
  /** Wie viele Runden (Gaben) gespielt wurden. */
  deals: number;
}

/** Stellschrauben der Platzhalterformel. */
export const RATING_TUNING = {
  /** Höchstens so viele Rangpunkte gewinnt oder verliert man in einem Spiel. */
  k: 10,
  /** So viele Rangpunkte Unterschied machen den Sieg zehnmal wahrscheinlicher (wie 400 bei Schach-Elo). */
  scale: 40,
};

/**
 * DIE FORMEL. Änderung des Rangwerts eines Spielers nach einem ganzen Spiel.
 *
 * Platzhalter nach Elo, paarweise: Gegen jeden anderen am Tisch zählt, wer am Ende mehr Punkte hat
 * (1 gewonnen, ½ gleich, 0 verloren), verglichen mit der erwarteten Gewinnchance aus dem Abstand der
 * Rangwerte. Änderung = k · Durchschnitt über alle anderen von (Ergebnis − Erwartung).
 * Wer stärkere Gegner hinter sich lässt oder selbst wenig Rangpunkte hat, gewinnt mehr; gegen schwächere
 * oder mit vielen eigenen Rangpunkten weniger. Gleich starke Vierertische: Erster +k/2, Letzter −k/2.
 */
export function ratingChange(i: RatingInput): number {
  const { k, scale } = RATING_TUNING;
  if (!i.others.length) return 0;
  let sum = 0;
  for (const o of i.others) {
    const expected = 1 / (1 + 10 ** ((o.rating - i.own) / scale));
    const score = i.points > o.points ? 1 : i.points < o.points ? 0 : 0.5;
    sum += score - expected;
  }
  return (k * sum) / i.others.length;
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

/**
 * Schlüssel eines Teilnehmers: Menschen nach Namen, Computer nur nach Stärke (ihre Namen wechseln je
 * Spielrunde, gleich starke Computer spielen gleich).
 */
export function ratingKey(p: { name: string; computer?: boolean; level?: string }): string {
  return p.computer ? `Computer (${p.level ?? 'mittel'})` : p.name;
}

/**
 * Übernimmt alte Computer-Schlüssel („Computer 1 (schwer)“) in die neuen („Computer (schwer)“), solange es
 * den neuen noch nicht gibt: Es zählt der kleinste Platz. Die alten Einträge fallen weg.
 */
export function migrateComputerKeys<T>(book: Readonly<Record<string, T>>): Record<string, T> {
  const out: Record<string, T> = {};
  const old: [number, string, T][] = [];
  for (const [k, v] of Object.entries(book)) {
    const m = /^Computer (\d+) \((\w+)\)$/.exec(k);
    if (m) old.push([Number(m[1]), m[2]!, v]);
    else out[k] = v;
  }
  old.sort((a, b) => a[0] - b[0]);
  for (const [, level, v] of old) if (!(`Computer (${level})` in out)) out[`Computer (${level})`] = v;
  return out;
}

/**
 * Wertet ein beendetes Spiel aus: `keys` und `totals` je Teilnehmer (gleiche Reihenfolge), `deals` die Zahl
 * der Runden. Ein Eintrag je verschiedenem Schlüssel. Alle Änderungen rechnen mit den Werten vor dem Spiel. Ohne gespielte Runde: nichts.
 */
export function rateTable(ratings: Readonly<Ratings>, rawKeys: readonly string[], rawTotals: readonly number[], deals: number, rawShares?: readonly number[]): RatingEntry[] {
  if (deals <= 0 || rawKeys.length !== rawTotals.length) return [];
  // Anteil selbst gespielter Spiele je Schlüssel (Vertretung durch den Computer): Änderung anteilig, unter der Hälfte keine.
  const shareOf = new Map<string, number>();
  rawKeys.forEach((k, i) => shareOf.set(k, Math.min(shareOf.get(k) ?? 1, rawShares?.[i] ?? 1)));
  // Gleiche Schlüssel (z. B. zwei gleich starke Computer) zählen als ein Teilnehmer mit ihrem Mittelwert.
  const sums = new Map<string, [number, number]>();
  rawKeys.forEach((k, i) => {
    const [sum, n] = sums.get(k) ?? [0, 0];
    sums.set(k, [sum + rawTotals[i]!, n + 1]);
  });
  const keys = [...sums.keys()];
  const totals = keys.map((k) => sums.get(k)![0] / sums.get(k)![1]);
  if (keys.length < 2) return [];
  const r = keys.map((k) => ratings[k] ?? RATING_START);
  return keys.flatMap((key, i) => {
    const share = shareOf.get(key) ?? 1;
    if (share < MIN_OWN_SHARE) return [];
    // Die Mitspieler rechnen mit dem Rangwert des Vertretenen, als hätte er selbst gespielt.
    const others = keys.flatMap((_, j) => (j === i ? [] : [{ rating: r[j]!, points: totals[j]! }]));
    const before = r[i]!;
    const delta = round1(ratingChange({ own: before, points: totals[i]!, others, deals }) * share);
    return [{ key, before, after: round1(before + delta), delta }];
  });
}

/** Wendet Änderungen auf Rangwerte an (neues Objekt). */
export function applyRating(ratings: Readonly<Ratings>, entries: readonly RatingEntry[]): Ratings {
  const out = { ...ratings };
  for (const e of entries) out[e.key] = e.after;
  return out;
}

/** Unter diesem Anteil selbst gespielter Spiele fließt eine Spielrunde nicht in den eigenen Rangwert ein. */
export const MIN_OWN_SHARE = 0.5;

/** Je Teilnehmer der Anteil der gewerteten Spiele, die er selbst (ohne Computer-Vertretung) gespielt hat. */
export function ownShares(s: SessionState): number[] {
  const deals = dealsPlayed(s);
  return s.players.map((_, i) => (deals > 0 ? Math.max(0, deals - (s.standInGames?.[i] ?? 0)) / deals : 1));
}

/** Gespielte Runden (Gaben) einer Spielrunde, ohne geschmissene. */
export const dealsPlayed = (s: SessionState): number => s.games.filter((g) => g.report.result.scoring !== 'kein-spiel').length;

/**
 * Wertet eine beendete Spielrunde (in Tills Worten: ein Spiel) aus. `keyOf` liefert den Schlüssel eines
 * Teilnehmers (Index in `session.players`), Standard `ratingKey`. Nicht beendet: keine Änderung.
 */
export function rateSession(
  ratings: Readonly<Ratings>,
  session: SessionState,
  keyOf: (player: number) => string = (i) => ratingKey(session.players[i]!),
): { ratings: Ratings; entries: RatingEntry[] } {
  if (!session.finished) return { ratings: { ...ratings }, entries: [] };
  const entries = rateTable(ratings, session.players.map((_, i) => keyOf(i)), session.totals, dealsPlayed(session), ownShares(session));
  return { ratings: applyRating(ratings, entries), entries };
}
