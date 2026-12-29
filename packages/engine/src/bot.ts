import { pick } from '@doppelkopf/core';
import { cardId } from './cards.js';
import { legalAnnouncements, legalPlays, legalReservations } from './game.js';
import { isTrump } from './rules.js';
import { type GameAction, type GameState, HOCHZEIT_FINDINGS, type Reservation, SEATS } from './types.js';

export interface RandomBotOptions {
  /** Wahrscheinlichkeit, statt "gesund" einen anderen erlaubten Vorbehalt zu melden. */
  reservationRate?: number;
  /** Wahrscheinlichkeit je Gelegenheit, eine erlaubte An-/Absage zu machen. */
  announceRate?: number;
  /** Wahrscheinlichkeit, eine Armut mitzunehmen. */
  acceptArmutRate?: number;
}

/**
 * Zufallsspieler, der nur erlaubte Aktionen wählt. Dient für Tests und als
 * einfachster Platzhalter für Computergegner. Liefert die nächste Aktion des
 * Spielers am Zug, oder vorher eine An-/Absage eines beliebigen Spielers.
 */
export function randomBotAction(state: GameState, rng: () => number, opts: RandomBotOptions = {}): GameAction | null {
  const { reservationRate = 0.1, announceRate = 0.03, acceptArmutRate = 0.5 } = opts;
  const seat = state.turn;
  switch (state.phase) {
    case 'reservations': {
      const options = legalReservations(state, seat!);
      const others = options.filter((r) => r.type !== 'gesund');
      const special = others.filter((r) => r.type !== 'solo');
      let r: Reservation = { type: 'gesund' };
      if (others.length > 0 && (rng() < reservationRate || !options.some((o) => o.type === 'gesund'))) {
        // Hochzeit, Armut und Schmeißen sind selten möglich und werden bevorzugt, wenn sie gehen.
        r = special.length > 0 && rng() < 0.7 ? pick(special, rng) : pick(others, rng);
      }
      return { type: 'declare', seat: seat!, reservation: r };
    }
    case 'hochzeit-stich':
      return { type: 'hochzeit-finding', seat: seat!, finding: pick(HOCHZEIT_FINDINGS, rng) };
    case 'armut-geben': {
      const c = state.contract;
      if (c?.type !== 'armut') return null;
      const hand = state.hands[c.poor]!;
      const trumps = hand.filter((x) => isTrump(x, 'karo'));
      const rest = hand.filter((x) => !isTrump(x, 'karo'));
      const fill: typeof hand = [];
      while (trumps.length + fill.length < c.cardCount) fill.push(rest.splice(Math.floor(rng() * rest.length), 1)[0]!);
      return { type: 'armut-give', seat: c.poor, cards: [...trumps, ...fill].map(cardId) };
    }
    case 'armut-angebot':
      return { type: 'armut-answer', seat: seat!, accept: rng() < acceptArmutRate };
    case 'armut-rueckgabe': {
      const c = state.contract;
      if (c?.type !== 'armut' || c.partner === null) return null;
      const hand = state.hands[c.partner]!.filter((x) => c.cardCount !== 4 || isTrump(x, 'karo'));
      const back = Array.from({ length: c.cardCount }, () => hand.splice(Math.floor(rng() * hand.length), 1)[0]!);
      return { type: 'armut-return', seat: c.partner, cards: back.map(cardId) };
    }
    case 'playing': {
      for (const s of SEATS) {
        const options = legalAnnouncements(state, s);
        if (options.length > 0 && rng() < announceRate) return { type: 'announce', seat: s, level: pick(options, rng) };
      }
      return { type: 'play', seat: seat!, card: cardId(pick(legalPlays(state), rng)) };
    }
    default:
      return null;
  }
}
