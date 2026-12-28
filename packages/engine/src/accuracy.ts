import { createRng } from '@doppelkopf/core';
import { type Card, cardId, parseCardId, sameFace } from './cards.js';
import type { ChoiceMove, MasterCompare } from './choices.js';
import { applyAction, legalPlays, pigActivation } from './game.js';
import { EXACT_TRICKS, pimcPoints } from './pimc.js';
import { PROFI_TUNING, botAction, lookaheadOptions, profiExactTricks, visibleSchweine } from './smart-bot.js';
import type { GameState, Seat } from './types.js';

/** Karte, die `profi` hier legt; sagt er vorher an, wird danach noch einmal gefragt. */
function masterCard(state: GameState, seat: Seat, rng: () => number): Card | null {
  let s = state;
  for (;;) {
    const a = botAction(s, seat, 'profi', rng);
    if (a?.type === 'play') return parseCardId(a.card);
    if (a?.type !== 'announce') return null;
    s = applyAction(s, a);
  }
}

/**
 * So oft wird `profi` je Stelle gefragt. Er verteilt die unbekannten Karten zufällig und legt bei fast gleich guten
 * Karten mal die eine, mal die andere. Gemessen an je 12 Spielen (rund 115 Stellen je Stufe), Übereinstimmung bei
 * einer / drei Fragen: Profi 83 / 92 %, Schwer 72 / 83 %, Mittel 68 / 83 %, Leicht 48 / 54 %, Zufall 31 / 39 %.
 */
const MASTER_TRIES = 3;

/** Verteilungen für den Vergleich in Spielpunkten: Zwei Rechnungen weichen je Karte nur um etwa 0,1 Punkte voneinander ab. */
const LOSS_SAMPLES = 640;
/** Kurz vor Schluss rechnet er wie der Meister jede Verteilung genau zu Ende; das dauert länger, schwankt aber weniger. */
const DEEP_SAMPLES = 160;
/** Höchstens so viele gemerkte Stellungen je Karte (`PimcOptions.maxWork`): Offene Blätter dauern sonst viele Sekunden. */
const DEEP_WORK = 100_000;

/** Hätte der Computer „Meister“ (`profi`) diese Karte auch gelegt, und was kostet sie? Nur mit dem Wissen des Spielers in dem Moment. */
export function compareWithMaster({ state, card }: ChoiceMove, seat: Seat): MasterCompare {
  const played = parseCardId(card);
  const same: MasterCompare = { trick: state.tricks.length + 1, played: card, best: null, loss: 0, eyes: 0 };
  let best: Card | null = null;
  for (let i = 0; i < MASTER_TRIES; i++) {
    const c = masterCard(state, seat, createRng(4711 + i));
    if (!c) throw new Error('Der Meister hat hier keine Karte');
    if (sameFace(c, played)) return same;
    best ??= c;
  }
  return { ...same, best: cardId(best!), ...costOf(state, seat, best!, played) };
}

function costOf(state: GameState, seat: Seat, best: Card, played: Card): Pick<MasterCompare, 'loss' | 'eyes'> {
  const unknown = { loss: null, eyes: null };
  // Abstechen mit einem höheren Schwein und falsch Bedienen kann die Vorausschau nicht bewerten.
  const legal = legalPlays(state);
  if (!legal.some((c) => sameFace(c, played)) || legal.some((c) => pigActivation(state, seat, c) === 'activate')) return unknown;
  const view = visibleSchweine(state, seat);
  const exactTricks = profiExactTricks(view);
  const samples = exactTricks > EXACT_TRICKS ? DEEP_SAMPLES : LOSS_SAMPLES;
  const r = pimcPoints(view, seat, [best, played], samples, createRng(815), { ...lookaheadOptions(), exactTricks, maxWork: DEEP_WORK, inference: PROFI_TUNING.search.inference, plan: true });
  return r ? { loss: Math.max(0, r.points[0]! - r.points[1]!) * (state.config.bock ? 2 : 1), eyes: r.eyes[0]! - r.eyes[1]! } : unknown;
}
