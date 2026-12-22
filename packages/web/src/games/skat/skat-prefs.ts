import { useCallback, useState } from 'react';
import type { SkatDeck } from './cards';

/** Welches Spiel die App zeigt. Doppelkopf bleibt der Standard. */
export type GameChoice = 'doppelkopf' | 'skat' | 'bauernskat';
const GAME_KEY = 'doppelkopf.game.v1';
export const GAMES: readonly { id: GameChoice; name: string; text: string }[] = [
  { id: 'doppelkopf', name: 'Doppelkopf', text: 'Zu viert, 48 Karten.' },
  { id: 'skat', name: 'Skat', text: 'Zu dritt gegen zwei Computer, mit Reizen und Skat.' },
  { id: 'bauernskat', name: 'Bauernskat', text: 'Zu zweit gegen den Computer oder online, mit offenen Stapeln.' },
];

export function loadGameChoice(): GameChoice {
  try {
    const v = localStorage.getItem(GAME_KEY);
    return v === 'skat' || v === 'bauernskat' ? v : 'doppelkopf';
  } catch {
    return 'doppelkopf';
  }
}

export function saveGameChoice(g: GameChoice): void {
  try {
    localStorage.setItem(GAME_KEY, g);
  } catch {
    // egal
  }
}

export interface SkatPrefs {
  deck: SkatDeck;
  /** Wie schnell die Computer ziehen. */
  tempo: 'ruhig' | 'normal' | 'schnell';
  /** Knopf „💡 Tipp“ am eigenen Zug (gegen den Computer; online entscheidet der Gastgeber). */
  tips: boolean;
  /** Beim Reizen zusätzlich ein Feld, in das man eine Reizzahl eintippt. */
  bidInput: boolean;
  /** Beim Reizen empfehlen, ob man weiter reizen oder passen soll (online nur, wenn der Tisch Tipps erlaubt). */
  bidAdvice: boolean;
}
export const TEMPO_FACTOR: Record<SkatPrefs['tempo'], number> = { ruhig: 1.6, normal: 1, schnell: 0.35 };
const PREFS_KEY = 'skat.prefs.v1';
const DEFAULT: SkatPrefs = { deck: 'franzoesisch', tempo: 'normal', tips: true, bidInput: false, bidAdvice: false };

export function loadSkatPrefs(): SkatPrefs {
  try {
    const r = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Partial<SkatPrefs>;
    return { deck: r.deck === 'deutsch' ? 'deutsch' : DEFAULT.deck, tempo: r.tempo === 'ruhig' || r.tempo === 'schnell' ? r.tempo : DEFAULT.tempo, tips: r.tips !== false, bidInput: r.bidInput === true, bidAdvice: r.bidAdvice === true };
  } catch {
    return DEFAULT;
  }
}

export function useSkatPrefs(): [SkatPrefs, (p: Partial<SkatPrefs>) => void] {
  const [prefs, setPrefs] = useState(loadSkatPrefs);
  const update = useCallback((p: Partial<SkatPrefs>) => {
    setPrefs((old) => {
      const n = { ...old, ...p };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(n));
      } catch {
        // egal
      }
      return n;
    });
  }, []);
  return [prefs, update];
}
