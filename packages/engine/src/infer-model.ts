import { type Card, RANKS, SUITS, eyes } from './cards.js';
import { trumpScheme } from './game.js';
import { isKreuzDame, isTrump, playSuit, trumpIndex } from './rules.js';
import { knownParty } from './simple-bot.js';
import type { GameState, Seat } from './types.js';
import { SEATS } from './types.js';

/**
 * Gelernter Rückschluss (Profi, Versuch): Für jede unbekannte Karte schätzt ein kleines Modell, bei welchem
 * Mitspieler sie liegt, aus dem, was jeder bisher gezeigt hat (Ansage, Partei, ausgespielte Trümpfe und
 * Farben, Schmieren, Fehlfarben). Gewichte aus `scripts/infer-train.py` (Softmax-Regression je Kartenbild
 * über Spiele von Schwer gegen Schwer). Eine Verteilung wiegt exp(Summe der Werte jeder Karte bei ihrem Halter).
 */
export const INFER_FEATS = 10;

export const faceIndex = (c: Card): number => SUITS.indexOf(c.suit) * 6 + RANKS.indexOf(c.rank);

/** Merkmale eines Mitspielers `s` aus Sicht von `me` (nur Normalspiel und stille Hochzeit sinnvoll). */
export function seatFeatures(state: GameState, me: Seat, s: Seat): number[] {
  const scheme = trumpScheme(state);
  const tricks = [...state.tricks.map((t) => ({ plays: t.plays, winner: t.winner as Seat | null })), ...(state.currentTrick?.plays.length ? [{ plays: state.currentTrick.plays, winner: null }] : [])];
  const mine = state.parties[me] ?? null;
  const kp = knownParty(state, me, s);
  let trumpsPlayed = 0;
  let ledTrump = 0;
  let ledSide = 0;
  let smears = 0;
  let kd = 0;
  let highTrumps = 0;
  const voids = new Set<string>();
  for (const t of tricks) {
    const led = playSuit(t.plays[0]!.card, scheme);
    t.plays.forEach((p, i) => {
      if (p.seat !== s) {
        return;
      }
      const tr = isTrump(p.card, scheme);
      if (tr) trumpsPlayed++;
      if (tr && trumpIndex(p.card, scheme) < 6) highTrumps++;
      if (isKreuzDame(p.card)) kd = 1;
      if (i === 0) {
        if (tr) ledTrump++;
        else ledSide++;
      } else {
        if (playSuit(p.card, scheme) !== led && led !== 'trumpf') voids.add(led);
        if (t.winner !== null && t.winner !== s && eyes(p.card) >= 10) smears++;
      }
    });
  }
  const announced = state.announcements.some((a) => a.seat === s && !a.reply) ? 1 : 0;
  return [announced, mine && kp === mine ? 1 : 0, mine && kp && kp !== mine ? 1 : 0, trumpsPlayed / 4, ledTrump / 2, ledSide / 2, smears / 2, kd, voids.size / 3, highTrumps / 2];
}

/** Gewichte [Kartenbild][Merkmal]; null = noch nicht trainiert. */
export let INFER_WEIGHTS: number[][] | null = [[-0.319, 0.118, 0.047, 1.137, -1.171, -1.122, 0.195, -0.039, 0.447, 0.081],
   [-0.998, 0.219, 0.134, 0.846, -0.011, -0.003, -0.27, -0.07, 0.558, 0.32],
   [-0.838, 0.013, 0.061, 0.964, -0.013, 0.246, -0.176, 0.116, 0.967, -0.125],
   [0.982, -1.366, -1.128, -0.469, 0.173, 0.231, 0.214, -2.18, 0.015, 0.054],
   [0.396, 0.173, 0.076, -1.137, 0.224, -0.083, -0.014, 0.239, 0.381, 0.098],
   [-0.768, -0.017, -0.015, 0.853, 0.027, 0.304, -0.451, 0.252, 0.823, 0.026],
   [-0.21, -0.167, 0.038, 0.466, -1.416, -1.049, 0.254, 0.743, 0.154, 0.172],
   [-0.745, 0.043, 0.111, 1.086, 0.125, 0.219, -0.417, 0.005, 0.127, -0.021],
   [-0.947, -0.144, -0.032, 0.785, 0.309, 0.645, 0.025, -0.153, 1.087, 0.155],
   [0.849, 0.107, -0.001, -1.075, 0.235, 0.009, -0.003, -0.836, 0.212, 0.4],
   [-0.052, 0.163, 0.101, -0.173, -0.002, -0.101, 0.027, -0.18, 0.227, -0.178],
   [-0.72, -0.024, 0.017, 1.079, -0.382, 0.358, -0.308, -0.178, 0.75, 0.394],
   [-0.595, 0.129, 0.086, 0.79, -1.763, -0.995, 0.27, 0.399, 0.893, 0.179],
   [0.795, -0.262, -0.156, -0.932, -0.231, -0.118, -0.073, 0.417, 0.478, -0.514],
   [-0.786, 0.141, 0.258, 0.581, 0.154, 0.409, 0.209, -0.051, 0.72, 0.001],
   [0.131, 0.156, 0.085, -0.132, -0.151, -0.053, 0.016, 0.213, 0.037, -0.382],
   [0.136, 0.111, -0.007, -0.273, 0.263, -0.117, -0.084, 0.214, 0.332, -0.293],
   [-0.908, 0.116, 0.087, 1.013, 0.051, 0.377, 0.279, -0.026, 0.949, 0.219],
   [0.511, -0.061, 0.004, -0.226, 0.151, -0.187, -0.328, 0.066, -0.277, -0.113],
   [0.294, -0.108, -0.01, -0.325, 0.51, -0.066, 0.167, 0.333, 0.344, 0.198],
   [0.257, -0.208, -0.034, -0.291, 0.49, -0.034, -0.004, 0.298, 0.26, 0.068],
   [0.172, -0.065, -0.021, -0.824, 0.006, -0.026, 0.114, -0.112, 0.401, -0.146],
   [0.108, -0.053, -0.041, -0.404, 0.039, 0.011, 0.127, -0.153, 0.178, -0.106],
   [-0.084, 0.305, 0.242, 0.186, 0.207, 0.078, 0.198, -0.085, 0.262, 0.043]];
export function setInferWeights(w: number[][] | null): void {
  INFER_WEIGHTS = w;
}

const cache = new WeakMap<GameState, { me: Seat; x: number[][] }>();

/** Gewicht einer Verteilung (ohne Normierung): exp(Summe w[Karte]·x[Halter]). */
export function learnedWeight(state: GameState, me: Seat, deal: readonly (readonly Card[])[]): number {
  const W = INFER_WEIGHTS;
  if (!W) return 1;
  const c = state.contract;
  if (c && c.type !== 'normal') return 1;
  let x = cache.get(state);
  if (!x || x.me !== me) {
    x = { me, x: SEATS.map((s) => (s === me ? [] : seatFeatures(state, me, s))) };
    cache.set(state, x);
  }
  let sum = 0;
  for (const s of SEATS) {
    if (s === me) continue;
    const xs = x.x[s]!;
    for (const card of deal[s]!) {
      const w = W[faceIndex(card)]!;
      for (let k = 0; k < INFER_FEATS; k++) sum += w[k]! * xs[k]!;
    }
  }
  return Math.exp(sum);
}
