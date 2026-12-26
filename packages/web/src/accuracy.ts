import { useEffect, useMemo, useState } from 'react';
import { type BotLevel, type GameReport, type GameState, type MasterCompare, type Seat, type SessionState, asGoodAsMaster, cardId, choiceMoves, replayReport } from '@doppelkopf/engine';
import { computeCompare } from './bot-client';
import { readJson, writeJson } from './storage';

/** Genauigkeit eines Spiels oder mehrerer: die eigenen Karten im Vergleich zum Computer „Meister“. */
export interface Accuracy {
  /** Alle eigenen Karten; wo es keine Wahl gab, legt der Meister dasselbe. */
  cards: number;
  /** Davon solche mit einer Wahl. */
  choices: number;
  /** Mit Wahl und genau dieselbe Karte wie der Meister. */
  same: number;
  /** Von allen Karten: so gut wie der Meister (keine Wahl, dieselbe Karte oder eine, die nichts kostet). */
  good: number;
  /** Spielpunkte, die alle Karten zusammen schlechter waren. */
  lost: number;
}

/**
 * Karten mit einer Wahl, die so gut wie die des Meisters waren. Gezeigt wird immer ihr Anteil an `choices`; gemerkt sind
 * die Karten ohne Wahl in `good` mitgezählt, damit ältere Einträge weiter gelten.
 */
export const goodChoices = (a: Pick<Accuracy, 'cards' | 'choices' | 'good'>): number => a.good - (a.cards - a.choices);

/** Ein einzelnes Spiel, dazu alle Karten, bei denen der Meister eine andere gelegt hätte. */
export interface GameAccuracy extends Accuracy {
  moves: Deviation[];
}
export interface Deviation extends MasterCompare {
  best: string;
}

/** Ab so vielen Spielpunkten gilt eine Karte als klar schlechter und kommt in die Tipps. Darunter ist der Unterschied kaum größer als die Unschärfe. */
export const COSTLY = 0.2;

/**
 * So schneiden die Computer selbst ab: Anteil der Karten mit Wahl so gut wie der Meister und Spielpunkte je Spiel schlechter.
 * Gemessen mit `scripts/accuracy-refs.ts` an 150 Spielen je Stufe; neu messen, wenn sich der Meister ändert.
 */
export const REFERENCES: { level: BotLevel; share: number; loss: number }[] = [
  { level: 'profi', share: 0.97, loss: 0.1 },
  { level: 'schwer', share: 0.84, loss: 0.6 },
  { level: 'mittel', share: 0.81, loss: 0.7 },
  { level: 'leicht', share: 0.68, loss: 1.5 },
];

/** Tatsächliches Spielende aus Sicht der eigenen Partei: ihre Augen und wie viele sie zum Sieg brauchte. */
export interface EndEyes {
  eyes: number;
  goal: number;
}

/** Welche Stufe erreicht man mit `to` statt `from` Augen? Genannt wird die höchste. */
function reached({ goal }: EndEyes, from: number, to: number): string {
  const steps: [number, string][] = [
    [30, 'das wäre nicht mehr unter 30'],
    [60, 'das wäre nicht mehr unter 60'],
    [90, 'das wäre nicht mehr unter 90'],
    [151, 'das wäre keine 90'],
    [181, 'das wäre keine 60'],
    [211, 'das wäre keine 30'],
    [goal, 'das würde zum Sieg reichen'],
  ];
  const step = steps.filter(([n]) => from < n && to >= n).sort((a, b) => a[0] - b[0]).at(-1);
  return step ? `, ${step[1]}` : '';
}

const comma = (v: number) => v.toFixed(1).replace('.', ',');

/** Was die Karte des Meisters im Schnitt gebracht hätte, z. B. „im Schnitt 15 Punkte mehr, statt 140 also etwa 155, das wäre keine 90“.
 * „Punkte“ sind die Augen, wie bei den Parteien in der Abrechnung; die der Wertung heißen immer „Spielpunkte“. */
export function gainText(x: MasterCompare, end: EndEyes): string {
  if (x.loss === null || x.eyes === null) return 'nicht zu schätzen';
  const more = Math.min(Math.round(x.eyes), 240 - end.eyes);
  const good = asGoodAsMaster(x);
  const eyes = `im Schnitt ${Math.abs(more)} ${Math.abs(more) === 1 ? 'Punkt' : 'Punkte'} ${more < 0 ? 'weniger' : 'mehr'}`;
  if (good) return more ? `gleich gut, ${eyes}` : 'gleich gut';
  if (more < 1) return `${more ? eyes : 'kaum mehr Punkte'}, aber öfter Sonderpunkte oder eine Gewinnstufe (etwa ${comma(x.loss)} Spielpunkte)`;
  // Kostet die Karte viel mehr, als die Augen vermuten lassen, liegt es an Sonderpunkten oder daran, dass es knapp war.
  const extra = more < 4 * x.loss ? `, dazu öfter Sonderpunkte oder eine Gewinnstufe (etwa ${comma(x.loss)} Spielpunkte)` : '';
  return `${eyes}, statt ${end.eyes} also etwa ${end.eyes + more}${reached(end, end.eyes, end.eyes + more)}${extra}`;
}

/** `moves`: alle Karten mit einer Wahl; `cards`: alle Karten des Spielers. */
export function summarize(moves: readonly MasterCompare[], cards: number): GameAccuracy {
  return {
    cards,
    choices: moves.length,
    same: moves.filter((x) => !x.best).length,
    good: cards - moves.filter((x) => !asGoodAsMaster(x)).length,
    lost: moves.reduce((a, x) => a + (x.loss ?? 0), 0),
    moves: moves.filter((x): x is Deviation => !!x.best),
  };
}

const NOTHING: Accuracy = { cards: 0, choices: 0, same: 0, good: 0, lost: 0 };
/** Mehrere Spiele zusammen; jede Karte zählt gleich viel. */
export const combine = (games: readonly Accuracy[]): Accuracy =>
  games.reduce((a, g) => ({ cards: a.cards + g.cards, choices: a.choices + g.choices, same: a.same + g.same, good: a.good + g.good, lost: a.lost + g.lost }), NOTHING);

/** v2: mit Augen je Karte. */
const KEY = 'doppelkopf.accuracy.v2';
/** So viele Spiele bleiben gemerkt, genug für eine lange Partie. */
const KEEP = 80;

/** Kurzer Schlüssel für ein Spiel aus Sicht eines Sitzes: Blätter und alle Züge. */
export function gameKey(hands: readonly (readonly string[])[], actions: readonly unknown[], seat: number): string {
  const text = JSON.stringify([seat, hands, actions]);
  let a = 5381;
  let b = 52711;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = (Math.imul(a, 33) ^ c) >>> 0;
    b = (Math.imul(b, 31) + c) >>> 0;
  }
  return a.toString(36) + b.toString(36);
}

const stateKey = (g: GameState, seat: number) => gameKey(g.initialHands.map((h) => h.map(cardId)), g.actions, seat);
const reportKey = (r: GameReport, seat: number) => gameKey(r.initialHands, r.actions, seat);

const isAccuracy = (x: unknown): x is GameAccuracy => {
  const a = x as GameAccuracy | null;
  return !!a && [a.cards, a.choices, a.same, a.good, a.lost].every((n) => typeof n === 'number') && Array.isArray(a.moves);
};

let known: Map<string, GameAccuracy> | null = null;
function memory(): Map<string, GameAccuracy> {
  if (!known) {
    const raw = readJson<unknown>(KEY);
    known = new Map((Array.isArray(raw) ? raw : []).filter((e): e is [string, GameAccuracy] => Array.isArray(e) && typeof e[0] === 'string' && isAccuracy(e[1])));
  }
  return known;
}

const LOG_KEY = 'doppelkopf.accuracy-log.v1';
/** So viele Spiele zählen im Langzeitschnitt. */
const LOG_MAX = 500;

/** Ein gewertetes Spiel für den Langzeitschnitt, als Summen; `at`: Zeit in ms. */
export interface AccuracyEntry extends Accuracy {
  key: string;
  at: number;
}

/** Gewertete Spiele, das älteste zuerst (ohne Tutorial, Blatt des Tages und nachgespielte Blätter). */
export function accuracyLog(): AccuracyEntry[] {
  const raw = readJson<unknown>(LOG_KEY);
  return (Array.isArray(raw) ? raw : []).filter(
    (e): e is AccuracyEntry => !!e && typeof e.key === 'string' && [e.at, e.cards, e.choices, e.same, e.good, e.lost].every((n) => typeof n === 'number'),
  );
}

/** Spiel in den Langzeitschnitt aufnehmen, jedes nur einmal. */
export function logAccuracy(key: string, { cards, choices, same, good, lost }: Accuracy, now = Date.now()): void {
  const log = accuracyLog();
  if (!cards || log.some((e) => e.key === key)) return;
  writeJson(LOG_KEY, [...log, { key, at: now, cards, choices, same, good, lost: Math.round(lost * 1000) / 1000 }].slice(-LOG_MAX));
}

const running = new Map<string, Promise<GameAccuracy | null>>();
/** Ein Spiel nach dem anderen. */
let queue: Promise<unknown> = Promise.resolve();

/**
 * Genauigkeit eines Spiels, im eigenen Worker gerechnet und gemerkt. Sie rechnet auch weiter, wenn die Abrechnung schon
 * zu ist, damit am Rundenende alles bereitliegt. null: ließ sich nicht rechnen.
 */
function accuracyOf(key: string, game: () => GameState, seat: number): Promise<GameAccuracy | null> {
  const done = memory().get(key);
  if (done) return Promise.resolve(done);
  let job = running.get(key);
  if (!job) {
    job = queue.then(async () => {
      try {
        const g = game();
        const moves: MasterCompare[] = [];
        for (const m of choiceMoves(g, seat as Seat)) {
          // Ohne Web Worker rechnet der Browser selbst: Dazwischen darf die Oberfläche reagieren.
          await new Promise((r) => setTimeout(r));
          const x = await computeCompare(m, seat as Seat);
          if (!x) return null;
          moves.push(x);
        }
        const accuracy = summarize(moves, g.tricks.filter((t) => t.plays.some((p) => p.seat === seat)).length);
        memory().set(key, accuracy);
        writeJson(KEY, [...memory()].slice(-KEEP));
        return accuracy;
      } catch {
        return null;
      } finally {
        running.delete(key);
      }
    });
    running.set(key, job);
    queue = job;
  }
  return job;
}

/** undefined: wird gerechnet, null: nichts zu zeigen. `game` null: nicht rechnen; `counts`: zählt im Langzeitschnitt. */
export function useAccuracy(game: GameState | null, seat: number, counts = false): GameAccuracy | null | undefined {
  // Online kommt derselbe Spielstand öfter als neues Objekt an: Nur ein anderes Spiel rechnet neu.
  const key = useMemo(() => game && stateKey(game, seat), [game, seat]);
  const [result, setResult] = useState<{ key: string; accuracy: GameAccuracy | null } | null>(null);
  useEffect(() => {
    if (!game || !key) return;
    let gone = false;
    void accuracyOf(key, () => game, seat).then((accuracy) => {
      if (accuracy && counts) logAccuracy(key, accuracy);
      if (!gone) setResult({ key, accuracy });
    });
    return () => {
      gone = true;
    };
  }, [key]);
  if (!key) return null;
  const now = memory().get(key) ?? (result?.key === key ? result.accuracy : undefined);
  return now?.choices === 0 ? null : now;
}

/** Spiele der Partie, in denen `me` mitgespielt hat und die gewertet wurden. */
export const ratedGames = (s: SessionState, me: number) =>
  s.games.flatMap((g, i) => {
    const seat = g.seatPlayers.indexOf(me);
    const r = g.report.result;
    return seat < 0 || r.aborted || r.scoring === 'kein-spiel' ? [] : [{ game: i + 1, seat, report: g.report }];
  });

export interface SessionAccuracy {
  /** Fertige und alle Spiele. */
  done: number;
  games: number;
  /** Fertige Spiele, die sich rechnen ließen. */
  rated: number;
  accuracy: Accuracy;
}

/** Genauigkeit über die ganze Partie. Meist liegt schon alles vor, fehlende Spiele (nach dem Neuladen) werden nachgerechnet. */
export function useSessionAccuracy(s: SessionState, me: number): SessionAccuracy {
  const games = useMemo(() => ratedGames(s, me).map((g) => ({ ...g, key: reportKey(g.report, g.seat) })), [s.games.length, me]);
  const [results, setResults] = useState<Record<string, GameAccuracy | null>>({});
  useEffect(() => {
    let gone = false;
    for (const g of games)
      void accuracyOf(g.key, () => replayReport(g.report), g.seat).then((a) => {
        if (a && !s.replay) logAccuracy(g.key, a);
        if (!gone) setResults((r) => ({ ...r, [g.key]: a }));
      });
    return () => {
      gone = true;
    };
  }, [games]);
  const known = games.map((g) => memory().get(g.key) ?? results[g.key]);
  return {
    done: known.filter((a) => a !== undefined).length,
    games: games.length,
    rated: known.filter((a) => !!a).length,
    accuracy: combine(known.flatMap((a) => a ?? [])),
  };
}
