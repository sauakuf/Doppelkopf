import { useEffect, useMemo, useState } from 'react';
import { type BotLevel, type GameReport, type GameState, type MasterCompare, type Seat, type SessionState, cardId, choiceMoves, replayReport } from '@doppelkopf/engine';
import { computeCompare } from './bot-client';
import { readJson, writeJson } from './storage';

/** Genauigkeit eines Spiels oder mehrerer: die eigenen Karten im Vergleich zum Computer „Meister“. */
export interface Accuracy {
  /** Karten, bei denen es eine Wahl gab. */
  total: number;
  /** Davon solche, die der Meister auch gelegt hätte. */
  same: number;
  /** Spielpunkte, die alle Karten zusammen schlechter waren. */
  lost: number;
  /** Die teuerste Karte; `game` (ab 1) nur über mehrere Spiele. */
  worst: (MasterCompare & { game?: number }) | null;
}

/**
 * So schneiden die Computer selbst ab: Anteil gleicher Karten und Spielpunkte je Karte schlechter. Gemessen mit
 * `scripts/accuracy-refs.ts` an 150 Spielen (rund 1.400 Karten) je Stufe, Unsicherheit etwa ± 1 Prozentpunkt und ± 0,01 Punkte; neu messen, wenn sich der Meister ändert.
 */
export const REFERENCES: { level: BotLevel; share: number; loss: number }[] = [
  { level: 'profi', share: 0.94, loss: 0.01 },
  { level: 'schwer', share: 0.82, loss: 0.06 },
  { level: 'mittel', share: 0.76, loss: 0.07 },
  { level: 'leicht', share: 0.56, loss: 0.17 },
];

export function summarize(moves: readonly MasterCompare[]): Accuracy {
  const worst = moves.reduce<MasterCompare | null>((a, x) => (x.best && x.loss > (a?.loss ?? 0) ? x : a), null);
  return { total: moves.length, same: moves.filter((x) => !x.best).length, lost: moves.reduce((a, x) => a + x.loss, 0), worst };
}

/** Mehrere Spiele zusammen; jede Karte zählt gleich viel. */
export function combine(games: readonly { game: number; accuracy: Accuracy }[]): Accuracy {
  const out: Accuracy = { total: 0, same: 0, lost: 0, worst: null };
  for (const { game, accuracy: a } of games) {
    out.total += a.total;
    out.same += a.same;
    out.lost += a.lost;
    if (a.worst && a.worst.loss > (out.worst?.loss ?? 0)) out.worst = { ...a.worst, game };
  }
  return out;
}

const KEY = 'doppelkopf.accuracy.v1';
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

const isAccuracy = (x: unknown): x is Accuracy => {
  const a = x as Accuracy | null;
  return !!a && [a.total, a.same, a.lost].every((n) => typeof n === 'number') && (a.worst === null || typeof a.worst?.played === 'string');
};

let known: Map<string, Accuracy> | null = null;
function memory(): Map<string, Accuracy> {
  if (!known) {
    const raw = readJson<unknown>(KEY);
    known = new Map((Array.isArray(raw) ? raw : []).filter((e): e is [string, Accuracy] => Array.isArray(e) && typeof e[0] === 'string' && isAccuracy(e[1])));
  }
  return known;
}

const running = new Map<string, Promise<Accuracy | null>>();
/** Ein Spiel nach dem anderen. */
let queue: Promise<unknown> = Promise.resolve();

/**
 * Genauigkeit eines Spiels, im eigenen Worker gerechnet und gemerkt. Sie rechnet auch weiter, wenn die Abrechnung schon
 * zu ist, damit am Rundenende alles bereitliegt. null: ließ sich nicht rechnen.
 */
function accuracyOf(key: string, game: () => GameState, seat: number): Promise<Accuracy | null> {
  const done = memory().get(key);
  if (done) return Promise.resolve(done);
  let job = running.get(key);
  if (!job) {
    job = queue.then(async () => {
      try {
        const moves: MasterCompare[] = [];
        for (const m of choiceMoves(game(), seat as Seat)) {
          // Ohne Web Worker rechnet der Browser selbst: Dazwischen darf die Oberfläche reagieren.
          await new Promise((r) => setTimeout(r));
          const x = await computeCompare(m, seat as Seat);
          if (!x) return null;
          moves.push(x);
        }
        const accuracy = summarize(moves);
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

/** undefined: wird gerechnet, null: nichts zu zeigen. `game` null: nicht rechnen. */
export function useAccuracy(game: GameState | null, seat: number): Accuracy | null | undefined {
  // Online kommt derselbe Spielstand öfter als neues Objekt an: Nur ein anderes Spiel rechnet neu.
  const key = useMemo(() => game && stateKey(game, seat), [game, seat]);
  const [result, setResult] = useState<{ key: string; accuracy: Accuracy | null } | null>(null);
  useEffect(() => {
    if (!game || !key) return;
    let gone = false;
    void accuracyOf(key, () => game, seat).then((accuracy) => !gone && setResult({ key, accuracy }));
    return () => {
      gone = true;
    };
  }, [key]);
  if (!key) return null;
  const now = memory().get(key) ?? (result?.key === key ? result.accuracy : undefined);
  return now?.total === 0 ? null : now;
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
  accuracy: Accuracy;
}

/** Genauigkeit über die ganze Partie. Meist liegt schon alles vor, fehlende Spiele (nach dem Neuladen) werden nachgerechnet. */
export function useSessionAccuracy(s: SessionState, me: number): SessionAccuracy {
  const games = useMemo(() => ratedGames(s, me).map((g) => ({ ...g, key: reportKey(g.report, g.seat) })), [s.games.length, me]);
  const [results, setResults] = useState<Record<string, Accuracy | null>>({});
  useEffect(() => {
    let gone = false;
    for (const g of games)
      void accuracyOf(g.key, () => replayReport(g.report), g.seat).then((a) => !gone && setResults((r) => ({ ...r, [g.key]: a })));
    return () => {
      gone = true;
    };
  }, [games]);
  const known = games.map((g) => ({ game: g.game, accuracy: memory().get(g.key) ?? results[g.key] }));
  return {
    done: known.filter((g) => g.accuracy !== undefined).length,
    games: games.length,
    accuracy: combine(known.flatMap((g) => (g.accuracy ? [{ game: g.game, accuracy: g.accuracy }] : []))),
  };
}
