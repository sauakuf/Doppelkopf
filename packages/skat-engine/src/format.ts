/**
 * Spielformat: wie viele Farben im Blatt, wie viele Spieler aktiv spielen, wie viele Karten jeder bekommt und
 * wie groß der Skat ist. Normal: 4 Farben, 3 Spieler, je 10 Karten, 2 im Skat.
 *
 * Skat zu fünft mit den Farben Voll (13, über Kreuz) und Leer (8, unter Karo): 48 Karten, 180 Augen.
 * - 'geber-setzt-aus': fünf am Tisch, der Geber setzt aus, vier spielen mit je 11 Karten, 4 im Skat.
 * - 'alle-spielen': alle fünf spielen mit je 9 Karten, 3 im Skat.
 * Gewonnen hat der Alleinspieler mit mehr als der Hälfte der Augen, Schneider liegt bei einem Viertel.
 */
import { type Suit, SUITS, SUITS6 } from './cards.js';

export type SkatVariant = 'normal' | 'fuenf-geber-setzt-aus' | 'fuenf-alle-spielen';

export interface SkatFormat {
  variant: SkatVariant;
  suits: readonly Suit[];
  /** Aktive Spieler in einem Spiel. */
  players: number;
  handSize: number;
  skatSize: number;
  totalEyes: number;
  /** Augen, mit denen der Alleinspieler gewinnt (normal 61). */
  winAt: number;
  /** Höchstens so viele Augen: Schneider (normal 30). */
  schneiderAt: number;
}

const make = (variant: SkatVariant, suits: readonly Suit[], players: number, handSize: number, skatSize: number): SkatFormat => {
  const totalEyes = suits.length * 30;
  return { variant, suits, players, handSize, skatSize, totalEyes, winAt: totalEyes / 2 + 1, schneiderAt: totalEyes / 4 };
};

export const FORMATS: Record<SkatVariant, SkatFormat> = {
  normal: make('normal', SUITS, 3, 10, 2),
  'fuenf-geber-setzt-aus': make('fuenf-geber-setzt-aus', SUITS6, 4, 11, 4),
  'fuenf-alle-spielen': make('fuenf-alle-spielen', SUITS6, 5, 9, 3),
};

export const NORMAL_FORMAT = FORMATS.normal;

/** Format eines Spiels (alte Spielstände ohne Angabe sind normales Skat). */
export const formatOf = (x: { config: { variant?: SkatVariant } } | { variant?: SkatVariant }): SkatFormat =>
  FORMATS[('config' in x ? x.config.variant : x.variant) ?? 'normal'];

/** Menschen bzw. Plätze am Tisch für eine Variante (bei 'geber-setzt-aus' einer mehr als aktiv). */
export const tablePlaces = (v: SkatVariant): number => (v === 'fuenf-geber-setzt-aus' || v === 'fuenf-alle-spielen' ? 5 : 3);
