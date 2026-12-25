import { createRng } from '@doppelkopf/core';
import { type Card, distinctFaces, parseCardId, sameFace } from './cards.js';
import { applyAction, createGame, legalPlays } from './game.js';
import { botAction } from './smart-bot.js';
import type { GameState, Seat } from './types.js';

/** Eine Stelle, an der der Spieler eine Wahl hatte: der Stand davor und die gelegte Karte. */
export interface ChoiceMove {
  state: GameState;
  card: string;
}

/** Alle Karten von `seat`, bei denen es mehr als eine Möglichkeit gab (falsch bedient zählt mit). */
export function choiceMoves(game: GameState, seat: Seat): ChoiceMove[] {
  let s = createGame(game.config, game.initialHands);
  const out: ChoiceMove[] = [];
  for (const a of game.actions) {
    if (a.type === 'play' && a.seat === seat) {
      const faces = distinctFaces(legalPlays(s));
      if (faces.length > 1 || !faces.some((c) => sameFace(c, parseCardId(a.card)))) out.push({ state: s, card: a.card });
    }
    s = applyAction(s, a);
  }
  return out;
}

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

/** Hätte der Computer „Meister“ (`profi`) diese Karte auch gelegt? Nur mit dem Wissen des Spielers in dem Moment. */
export function playsLikeMaster({ state, card }: ChoiceMove, seat: Seat): boolean {
  const played = parseCardId(card);
  for (let i = 0; i < MASTER_TRIES; i++) {
    const c = masterCard(state, seat, createRng(4711 + i));
    if (c && sameFace(c, played)) return true;
  }
  return false;
}
