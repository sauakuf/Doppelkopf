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
      for (let k = 0; k < w.length; k++) sum += w[k]! * xs[k]!;
    }
  }
  return Math.exp(sum);
}
