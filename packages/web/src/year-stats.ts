import type { SoloKind } from '@doppelkopf/engine';
import type { YearGame, YearRound } from './year';

/** Auswertung für den Jahresrückblick: reine Funktionen über die aufgezeichneten Partien. */

/** Schlüssel eines Teilnehmers: „Du“, Name des Mitspielers oder „Computer (Stärke)“ wie in der Rangliste. */
export const ME = 'Du';
const COMPUTER = 'Computer';
export const isComputerKey = (key: string): boolean => key.startsWith(COMPUTER);
const keyOf = (r: YearRound, p: number): string => (p === r.me ? ME : r.bots[p] == null ? r.names[p]! : r.bots[p] === '?' ? COMPUTER : `${COMPUTER} (${r.bots[p]})`);

/** Kennzahlen einer Menge von Ergebnissen. `won`/`decided` zählen nur Spiele, deren Sieger bekannt ist. */
export interface Summary {
  n: number;
  won: number;
  decided: number;
  sum: number;
  avg: number;
  median: number;
}

/** Ein Spiel aus Sicht eines Teilnehmers. */
export interface Entry {
  round: YearRound;
  game: YearGame;
  player: number;
  key: string;
  points: number;
  /** null: Sieger unbekannt. */
  won: boolean | null;
  /** Höchste eigene Ansage (siehe `YearGame.ann`), null: keine, undefined: nicht aufgezeichnet. */
  ann: number | null | undefined;
  /** Eigenes Solo (auch stille Hochzeit nicht). */
  solo: boolean;
  time: number;
}

export function median(xs: readonly number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export function summarize(es: readonly Pick<Entry, 'points' | 'won'>[]): Summary {
  const sum = es.reduce((a, e) => a + e.points, 0);
  return {
    n: es.length,
    won: es.filter((e) => e.won).length,
    decided: es.filter((e) => e.won !== null).length,
    sum,
    avg: es.length ? sum / es.length : 0,
    median: median(es.map((e) => e.points)),
  };
}

const timeOf = (r: YearRound, g: YearGame) => Date.parse(r.t) + g.s * 1000;
const sideOf = (g: YearGame, p: number): 're' | 'kontra' | null => (g.re && g.pts[p] !== null ? (g.re.includes(p) ? 're' : 'kontra') : null);

/** Mit wem gespielt wurde: `freunde` = mindestens ein weiterer Mensch am Tisch. */
export type Company = 'alle' | 'freunde' | 'computer';

/** Spiele eines Jahres (Ortszeit) je Teilnehmer. Vom Computer vertretene Spiele zählen für den Vertretenen nicht. */
export function entriesOf(rounds: readonly YearRound[], year: number, company: Company = 'alle'): Entry[] {
  const out: Entry[] = [];
  for (const round of rounds) {
    const friends = round.bots.filter((b) => b === null).length > 1;
    if (company !== 'alle' && friends !== (company === 'freunde')) continue;
    for (const game of round.games) {
      const time = timeOf(round, game);
      if (game.k === 'kein' || new Date(time).getFullYear() !== year) continue;
      game.pts.forEach((points, player) => {
        if (points === null || game.bot?.includes(player)) return;
        const side = sideOf(game, player);
        const own = game.ann?.find(([p]) => p === player);
        const annKnown = !round.est || (round.est === 'archiv' && player === round.me);
        out.push({
          round,
          game,
          player,
          key: keyOf(round, player),
          points,
          won: side === null || game.win === undefined ? null : game.win === side,
          ann: own ? own[1] : annKnown ? null : undefined,
          solo: game.k === 'solo' && game.by === player,
          time,
        });
      });
    }
  }
  return out;
}

/** Jahre mit Spielen, das jüngste zuerst. */
export function yearsOf(rounds: readonly YearRound[]): number[] {
  const ys = new Set(rounds.flatMap((r) => r.games.filter((g) => g.k !== 'kein').map((g) => new Date(timeOf(r, g)).getFullYear())));
  return [...ys].sort((a, b) => b - a);
}

/** Teilnehmer: du, dann Menschen nach Zahl der Spiele, dann Computer. */
export function playersOf(es: readonly Entry[]): { key: string; games: number }[] {
  const n = new Map<string, number>();
  for (const e of es) n.set(e.key, (n.get(e.key) ?? 0) + 1);
  const rank = (k: string) => (k === ME ? 0 : isComputerKey(k) ? 2 : 1);
  return [...n].map(([key, games]) => ({ key, games })).sort((a, b) => rank(a.key) - rank(b.key) || b.games - a.games || a.key.localeCompare(b.key, 'de'));
}

/** Soli je Art, häufigste zuerst (null: Art unbekannt). */
export function soloKinds(soli: readonly Entry[]): { kind: SoloKind | null; s: Summary }[] {
  const by = new Map<SoloKind | null, Entry[]>();
  for (const e of soli) by.set(e.game.solo ?? null, [...(by.get(e.game.solo ?? null) ?? []), e]);
  return [...by].map(([kind, list]) => ({ kind, s: summarize(list) })).sort((a, b) => b.s.n - a.s.n);
}

/** Runden von vorn (1, 2, 3 …) oder vom Ende der Partie gezählt (1 = letzte). */
export type RoundCount = 'vorn' | 'hinten';

/**
 * Je Runde innerhalb der Partie. Vom Ende gezählt fehlen nicht beendete Partien (dort gab es keine letzte Runde).
 * Runden ohne passendes Spiel stehen mit n = 0 dazwischen; `base` zählt alle Spiele des Spielers in dieser Runde.
 */
export function byRound(all: readonly Entry[], pick: (e: Entry) => boolean, count: RoundCount): { round: number; s: Summary; base: number }[] {
  const no = (e: Entry) => (count === 'vorn' ? e.game.r : e.round.done ? e.round.rounds - e.game.r + 1 : 0);
  const max = all.reduce((m, e) => Math.max(m, no(e)), 0);
  return Array.from({ length: max }, (_, i) => {
    const here = all.filter((e) => no(e) === i + 1);
    return { round: i + 1, s: summarize(here.filter(pick)), base: here.length };
  });
}

export interface PairStats {
  a: string;
  b: string;
  s: Summary;
}

/**
 * Paarungen: Spiele, in denen zwei Teilnehmer in derselben Partei waren (Punkte je Spieler). Paare aus zwei
 * Computern fehlen. `defenders`: auch die Gegner eines Alleinspielers, die zu dritt eine Partei sind.
 */
export function pairings(es: readonly Entry[], defenders = false): PairStats[] {
  const byGame = new Map<YearGame, Entry[]>();
  for (const e of es) byGame.set(e.game, [...(byGame.get(e.game) ?? []), e]);
  const by = new Map<string, { a: string; b: string; list: Entry[] }>();
  for (const [game, list] of byGame) {
    if (!game.re || (!defenders && game.re.length !== 2)) continue;
    list.forEach((x, i) => {
      for (const y of list.slice(i + 1)) {
        if (sideOf(game, x.player) !== sideOf(game, y.player) || (isComputerKey(x.key) && isComputerKey(y.key))) continue;
        const first = x.key === ME || (y.key !== ME && (isComputerKey(y.key) || (!isComputerKey(x.key) && x.key.localeCompare(y.key, 'de') <= 0)));
        const [a, b] = first ? [x.key, y.key] : [y.key, x.key];
        const id = JSON.stringify([a, b]);
        const cur = by.get(id) ?? { a, b, list: [] };
        cur.list.push(x);
        by.set(id, cur);
      }
    });
  }
  return [...by.values()].map(({ a, b, list }) => ({ a, b, s: summarize(list) })).sort((x, y) => y.s.n - x.s.n || y.s.avg - x.s.avg);
}

/** Ansagen eines Spielers, je Spiel die höchste eigene: 're', 'kontra' oder die Absage (1–4), -1 = Stufe unbekannt. */
export function announcementRows(es: readonly Entry[]): { level: 're' | 'kontra' | number; s: Summary }[] {
  const order = ['re', 'kontra', 1, 2, 3, 4, -1] as const;
  const levelOf = (e: Entry) => (e.ann === 0 ? (sideOf(e.game, e.player) ?? 're') : e.ann);
  return order.map((level) => ({ level, s: summarize(es.filter((e) => levelOf(e) === level)) })).filter((x) => x.s.n > 0);
}

export const announced = (e: Entry): boolean => e.ann != null;

export interface Highlights {
  /** Partien mit mindestens einem Spiel, beendete und davon gewonnene (Platz 1). */
  rounds: number;
  finished: number;
  first: number;
  best: Entry | null;
  worst: Entry | null;
  /** Längste Folge gewonnener Spiele. */
  streak: number;
  bestRound: { points: number; time: number } | null;
  busiestDay: { time: number; games: number } | null;
}

/** Höhepunkte eines Spielers (`mine`: seine Spiele). */
export function highlights(mine: readonly Entry[]): Highlights {
  const sorted = [...mine].sort((a, b) => a.time - b.time);
  const rounds = new Map<YearRound, Entry>();
  const days = new Map<string, { time: number; games: number }>();
  let run = 0;
  let streak = 0;
  let best: Entry | null = null;
  let worst: Entry | null = null;
  for (const e of sorted) {
    rounds.set(e.round, e);
    const day = new Date(e.time).toDateString();
    const d = days.get(day) ?? { time: e.time, games: 0 };
    d.games++;
    days.set(day, d);
    run = e.won ? run + 1 : e.won === null ? run : 0;
    streak = Math.max(streak, run);
    if (e.points > (best?.points ?? 0)) best = e;
    if (e.points < (worst?.points ?? 0)) worst = e;
  }
  const done = [...rounds].filter(([r]) => r.done && r.totals);
  const total = ([r, e]: (typeof done)[number]) => r.totals![e.player]!;
  const top = done.reduce<(typeof done)[number] | null>((m, x) => (!m || total(x) > total(m) ? x : m), null);
  return {
    rounds: rounds.size,
    finished: done.length,
    first: done.filter((x) => total(x) === Math.max(...x[0].totals!)).length,
    best,
    worst,
    streak,
    bestRound: top && { points: total(top), time: top[1].time },
    busiestDay: [...days.values()].reduce<{ time: number; games: number } | null>((m, d) => (!m || d.games > m.games ? d : m), null),
  };
}

/** Je Monat (0–11) mit mindestens einem Spiel. */
export function byMonth(mine: readonly Entry[]): { month: number; s: Summary }[] {
  return Array.from({ length: 12 }, (_, month) => ({ month, s: summarize(mine.filter((e) => new Date(e.time).getMonth() === month)) })).filter((m) => m.s.n > 0);
}
