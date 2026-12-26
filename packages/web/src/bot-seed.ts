import type { GameState } from '@doppelkopf/engine';

/** Zufall eines Computerzugs bei festem Startwert: für jeden Zug anders, bei gleicher Lage gleich. */
export const botMoveSeed = (seed: number, g: Pick<GameState, 'actions'>): number => seed + g.actions.length * 7919;
