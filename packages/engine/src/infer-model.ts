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
export const INFER_FEATS = 16;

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
  const ledBy: Record<string, number> = { kreuz: 0, pik: 0, herz: 0 };
  const discards: Record<string, number> = { kreuz: 0, pik: 0, herz: 0 };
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
        else {
          ledSide++;
          if (p.card.suit in ledBy) ledBy[p.card.suit]!++;
        }
      } else {
        const ps = playSuit(p.card, scheme);
        if (ps !== led && !tr && p.card.suit in discards) discards[p.card.suit]!++;
        if (ps !== led && led !== 'trumpf') voids.add(led);
        if (t.winner !== null && t.winner !== s && eyes(p.card) >= 10) smears++;
      }
    });
  }
  const announced = state.announcements.some((a) => a.seat === s && !a.reply) ? 1 : 0;
  return [announced, mine && kp === mine ? 1 : 0, mine && kp && kp !== mine ? 1 : 0, trumpsPlayed / 4, ledTrump / 2, ledSide / 2, smears / 2, kd, voids.size / 3, highTrumps / 2, ledBy.kreuz! / 2, ledBy.pik! / 2, ledBy.herz! / 2, discards.kreuz! / 2, discards.pik! / 2, discards.herz! / 2];
}

/** Gewichte [Kartenbild][Merkmal]; null = noch nicht trainiert. */
export let INFER_WEIGHTS: number[][] | null = [[-0.309, 0.137, 0.136, 0.885, -1.325, -1.17, 0.163, 0.15, 0.066, 0.274],
   [-0.694, -0.011, 0.063, 0.992, 0.221, 0.21, -0.194, -0.044, 0.583, 0.196],
   [-1.05, 0.019, 0.023, 0.838, -0.039, 0.351, -0.267, -0.083, 0.531, 0.062],
   [0.852, -1.187, -1.045, -0.16, 0.153, 0.224, 0.035, -2.134, 0.129, 0.101],
   [0.312, 0.016, -0.004, -0.871, 0.35, -0.123, -0.025, 0.176, 0.412, -0.092],
   [-0.918, 0.107, 0.095, 0.81, -0.101, 0.33, -0.193, -0.203, 0.747, 0.081],
   [-0.291, 0.01, 0.081, 0.829, -1.305, -1.113, 0.04, 0.165, 0.419, 0.289],
   [-0.718, 0.021, 0.086, 1.314, 0.136, 0.187, -0.159, -0.058, 0.402, 0.032],
   [-0.995, -0.145, -0.127, 0.813, 0.061, 0.466, -0.151, 0.044, 0.645, 0.131],
   [0.814, 0.11, 0.037, -0.737, 0.243, -0.073, -0.044, -0.87, -0.004, 0.176],
   [0.125, -0.006, 0.047, -0.458, 0.025, -0.063, 0.049, 0.127, 0.419, -0.086],
   [-0.785, -0.021, -0.045, 0.927, -0.156, 0.423, -0.062, 0.003, 0.696, 0.166],
   [-0.341, 0.206, 0.11, 0.559, -1.541, -1.083, 0.188, 0.218, 0.322, 0.227],
   [0.841, -0.152, -0.097, -1.082, -0.08, -0.119, -0.046, 0.542, 0.177, -0.623],
   [-0.812, 0.014, -0.002, 0.792, -0.079, 0.456, 0.076, -0.197, 0.706, 0.123],
   [0.193, -0.043, -0.022, -0.55, -0.054, -0.028, 0.012, 0.15, 0.441, -0.176],
   [0.108, 0.032, -0.001, -0.466, 0.139, 0.029, 0.084, 0.178, 0.51, -0.212],
   [-0.853, 0.07, 0.069, 0.836, -0.171, 0.42, 0.136, -0.234, 0.94, 0.278],
   [0.468, -0.013, 0.086, -0.251, 0.209, -0.061, -0.121, -0.061, -0.122, -0.18],
   [0.207, 0.024, 0.033, -0.155, 0.419, -0.003, 0.054, 0.215, 0.329, 0.155],
   [0.204, -0.138, -0.077, -0.24, 0.404, -0.049, 0.021, 0.424, 0.125, 0.18],
   [0.199, 0.014, 0.022, -0.572, 0.072, -0.007, 0.014, 0.062, 0.206, -0.385],
   [0.091, 0.052, 0.045, -0.586, 0.034, -0.032, 0.079, 0.02, 0.21, 0.097],
   [0.058, 0.211, 0.123, -0.017, 0.442, 0.026, 0.065, 0.047, 0.256, 0.065]];
/** Zweites Modell mit 16 Merkmalen (dazu ausgespielte und abgeworfene Fehlfarben). */
export const INFER_WEIGHTS2: number[][] = [[-0.231, 0.036, 0.065, 0.453, -1.453, -0.935, 0.176, 0.116, 0.381, 0.334, -0.047, -0.398, -0.49, -1.093, 0.041, 0.166],
   [-0.73, 0.036, 0.138, 0.871, 0.216, 0.164, -0.067, -0.012, 1.056, 0.161, 0.074, -0.12, 0.211, -0.577, 0.004, -0.086],
   [-1.088, -0.045, 0.025, 0.951, -0.04, 0.265, -0.315, -0.059, 0.452, -0.098, 0.633, -0.391, 0.023, -0.613, 0.3, -0.43],
   [0.916, -1.188, -1.079, -0.394, 0.124, 0.153, -0.079, -2.136, 0.124, 0.147, 0.101, 0.009, 0.043, 0.124, 0.105, -0.22],
   [0.364, -0.004, -0.015, -0.762, 0.278, -0.088, -0.024, 0.153, 0.277, -0.037, -0.073, -0.02, 0.005, 0.282, 0.203, 0.12],
   [-0.931, 0.06, 0.054, 0.842, -0.116, 0.139, -0.192, -0.053, 0.906, 0.116, 0.424, -0.127, -0.158, -0.371, 0.101, -0.004],
   [-0.36, 0.041, 0.086, 0.8, -1.396, -0.846, 0.091, 0.265, 0.596, 0.171, -0.398, 0.203, -0.652, 0.32, -0.752, 0.127],
   [-0.824, 0.144, 0.155, 0.761, 0.243, 0.196, -0.129, -0.15, 0.791, -0.042, 0.039, 0.02, 0.137, -0.263, -1.001, 0.247],
   [-1.146, 0.119, 0.068, 0.564, 0.02, 0.373, -0.191, -0.039, 0.544, 0.025, -0.146, 0.724, -0.205, 0.058, -0.347, 0.129],
   [0.781, 0.112, 0.041, -0.625, 0.327, -0.028, -0.089, -0.927, -0.042, 0.115, -0.012, -0.003, -0.013, -0.068, -0.132, 0.285],
   [0.119, -0.011, 0.03, -0.137, 0.07, -0.072, 0.007, 0.176, 0.16, -0.095, 0.029, -0.207, 0.106, 0.218, 0.406, 0.087],
   [-0.709, -0.131, -0.083, 0.886, -0.279, 0.426, -0.007, -0.026, 0.695, 0.138, -0.233, 0.659, -0.0, 0.048, -0.189, -0.049],
   [-0.331, 0.262, 0.153, 0.499, -1.508, -0.97, 0.153, 0.261, 0.422, 0.091, -0.485, -0.157, -0.327, 0.357, -0.11, -0.736],
   [0.864, -0.161, -0.116, -0.823, 0.032, -0.107, -0.017, 0.643, -0.194, -0.594, -0.099, 0.085, -0.094, 0.548, 0.31, 0.055],
   [-0.668, -0.061, -0.099, 0.689, 0.064, 0.341, 0.146, -0.121, 0.674, 0.041, -0.073, -0.138, 0.553, 0.263, 0.362, -0.183],
   [0.155, 0.025, 0.058, -0.579, -0.058, -0.046, 0.03, 0.202, 0.318, -0.066, -0.086, -0.061, 0.101, 0.144, 0.114, 0.385],
   [0.071, 0.128, 0.041, -0.329, 0.212, 0.03, 0.083, 0.129, 0.366, -0.287, 0.087, -0.039, -0.018, -0.084, 0.163, 0.321],
   [-0.905, 0.028, 0.027, 0.646, -0.191, 0.283, 0.084, -0.205, 0.835, 0.284, -0.248, -0.117, 0.648, 0.026, 0.213, 0.039],
   [0.353, 0.048, 0.179, -0.441, 0.316, -0.025, -0.054, -0.067, 0.063, -0.177, 0.027, -0.097, 0.044, -0.13, 0.022, 0.02],
   [0.238, -0.066, -0.009, -0.354, 0.489, -0.045, 0.039, 0.194, 0.238, 0.206, 0.067, -0.011, -0.102, 0.053, -0.072, -0.143],
   [0.276, -0.137, -0.127, -0.157, 0.266, 0.072, 0.162, 0.347, 0.141, 0.156, 0.044, -0.091, 0.118, 0.19, -0.278, 0.347],
   [0.252, 0.042, 0.055, -0.36, 0.045, -0.005, -0.028, 0.082, -0.167, -0.371, -0.066, 0.05, 0.011, 0.19, 0.212, 0.021],
   [0.106, -0.066, -0.026, -0.358, -0.086, 0.017, 0.056, 0.058, 0.201, 0.124, -0.084, 0.021, 0.08, -0.01, -0.125, -0.036],
   [0.068, 0.241, 0.132, 0.269, 0.223, 0.009, 0.096, 0.062, 0.061, 0.089, -0.132, 0.175, -0.034, 0.019, 0.262, 0.058]];

export function setInferWeights(w: number[][] | null): void {
  INFER_WEIGHTS = w;
}

const cache = new WeakMap<GameState, { me: Seat; x: number[][] }>();

/** Gewicht einer Verteilung (ohne Normierung): exp(Summe w[Karte]·x[Halter]). */
export function learnedWeight(state: GameState, me: Seat, deal: readonly (readonly Card[])[], model = 1): number {
  const W = model === 2 ? INFER_WEIGHTS2 : INFER_WEIGHTS;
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
      for (let k = 0; k < w.length; k++) sum += w[k]! * xs[k]!;
    }
  }
  return Math.exp(sum);
}
