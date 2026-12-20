import { cardId } from './cards.js';
import { canAccuse, trumpScheme } from './game.js';
import { playSuit } from './rules.js';
import type { BotLevel } from './smart-bot.js';
import type { GameAction, GameState, Seat } from './types.js';
import { SEATS } from './types.js';

/**
 * Falschbedienen, das jeder am Tisch beweisen kann: Ein Spieler hat eine Farbe (oder Trumpf) nicht bedient
 * und später doch eine Karte dieser Farbe gelegt. Nur aus offen gelegten Karten, ohne Blick in fremde Hände.
 * Je Spieler der früheste Stich (Nummer ab 1).
 */
export function provableRevokes(state: GameState): { seat: Seat; trick: number }[] {
  if (!state.contract) return [];
  const scheme = trumpScheme(state);
  const tricks = [...state.tricks.map((t) => t.plays), ...(state.currentTrick?.plays.length ? [state.currentTrick.plays] : [])];
  const out: { seat: Seat; trick: number }[] = [];
  for (const seat of SEATS) {
    for (let i = 0; i < tricks.length; i++) {
      const plays = tricks[i]!;
      const led = playSuit(plays[0]!.card, scheme);
      const mine = plays.find((p, k) => k > 0 && p.seat === seat);
      if (!mine || playSuit(mine.card, scheme) === led) continue;
      const later = tricks.slice(i + 1).some((t) => t.some((p) => p.seat === seat && playSuit(p.card, scheme) === led));
      const caught = state.accusations?.some((a) => a.correct && a.accused === seat && a.trick === i + 1);
      if (later && !caught) {
        out.push({ seat, trick: i + 1 });
        break;
      }
    }
  }
  return out;
}

/** Kleiner, fester Zufall je Spiel, Computer und Fall: Mittel bemerkt ein Falschbedienen in der Hälfte der Fälle. */
function coin(state: GameState, seat: Seat, accused: Seat, trick: number): boolean {
  const text = `${state.initialHands[seat]!.map(cardId).join(',')}|${accused}|${trick}`;
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return ((h >>> 0) % 2) === 0;
}

/**
 * Ruft ein Computer „Falsch bedient!“? Computer bedienen selbst nie falsch. Ob sie es bei anderen bemerken,
 * hängt von der Stärke ab: Leicht nie, Mittel in der Hälfte der Fälle, Schwer immer, sobald es beweisbar ist.
 * Sie rufen nur, wenn sie sicher sind, also nie zu Unrecht.
 */
export function botAccusation(state: GameState, seat: Seat, level: BotLevel): GameAction | null {
  if (level !== 'mittel' && level !== 'schwer' && level !== 'profi' && level !== 'profi2' && level !== 'gott') return null;
  if (!canAccuse(state, seat)) return null;
  for (const r of provableRevokes(state)) {
    if (r.seat === seat) continue;
    if (level === 'mittel' && !coin(state, seat, r.seat, r.trick)) continue;
    // Gerufen wird die ausgespielte Farbe des Stichs.
    const led = (r.trick === state.tricks.length + 1 ? state.currentTrick! : state.tricks[r.trick - 1]!).plays[0]!.card;
    const suit = playSuit(led, trumpScheme(state));
    return { type: 'accuse', seat, accused: r.seat, suit };
  }
  return null;
}
