import { useCallback, useState } from 'react';
import { readJson, readText, writeJson, writeText } from '../../storage';
import type { SkatDeck } from './cards';

/** Welches Spiel die App zeigt. Doppelkopf bleibt der Standard. */
export type GameChoice = 'doppelkopf' | 'skat' | 'bauernskat' | 'schafkopf' | 'maumau' | 'stiche' | 'schwimmen';
const GAME_KEY = 'doppelkopf.game.v1';
export const GAMES: readonly { id: GameChoice; name: string; text: string }[] = [
  { id: 'doppelkopf', name: 'Doppelkopf', text: 'Zu viert, 48 Karten.' },
  { id: 'skat', name: 'Skat', text: 'Zu dritt gegen zwei Computer, mit Reizen und Skat.' },
  { id: 'bauernskat', name: 'Bauernskat', text: 'Zu zweit gegen den Computer oder online, mit offenen Stapeln.' },
  { id: 'schafkopf', name: 'Schafkopf', text: 'Zu viert gegen Computer oder online, mit Rufspiel, Wenz und Solo.' },
  { id: 'maumau', name: 'Mau-Mau', text: 'Zu zweit bis zu sechst, gegen Computer oder online. Mit 7, 8 und Bube als Sonderkarten.' },
  { id: 'stiche', name: 'Stiche ansagen', text: 'Zu dritt bis zu sechst, gegen Computer oder online: Sag vorher, wie viele Stiche du machst.' },
  { id: 'schwimmen', name: 'Schwimmen (31)', text: 'Zu zweit bis zu neunt, kurze Partien, schnell gelernt.' },
];

export function loadGameChoice(): GameChoice {
  const v = readText(GAME_KEY);
  return GAMES.find((g) => g.id === v)?.id ?? 'doppelkopf';
}

export const saveGameChoice = (g: GameChoice): void => writeText(GAME_KEY, g);

/** Kartengröße am Skat- und Bauernskat-Tisch. */
export type CardSize = 'normal' | 'gross' | 'sehrgross';
export const CARD_SIZES: readonly { id: CardSize; name: string }[] = [
  { id: 'normal', name: 'Normal' },
  { id: 'gross', name: 'Groß' },
  { id: 'sehrgross', name: 'Sehr groß' },
];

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
  /** Größe der Karten, für große Monitore. */
  cardSize: CardSize;
}
export const TEMPO_FACTOR: Record<SkatPrefs['tempo'], number> = { ruhig: 1.6, normal: 1, schnell: 0.35 };
const PREFS_KEY = 'skat.prefs.v1';
const DEFAULT: SkatPrefs = { deck: 'franzoesisch', tempo: 'normal', tips: true, bidInput: false, bidAdvice: false, cardSize: 'normal' };

export function loadSkatPrefs(): SkatPrefs {
  const r = readJson<Partial<SkatPrefs>>(PREFS_KEY) ?? {};
  return { deck: r.deck === 'deutsch' ? 'deutsch' : DEFAULT.deck, tempo: r.tempo === 'ruhig' || r.tempo === 'schnell' ? r.tempo : DEFAULT.tempo, tips: r.tips !== false, bidInput: r.bidInput === true, bidAdvice: r.bidAdvice === true, cardSize: CARD_SIZES.find((x) => x.id === r.cardSize)?.id ?? DEFAULT.cardSize };
}

export function useSkatPrefs(): [SkatPrefs, (p: Partial<SkatPrefs>) => void] {
  const [prefs, setPrefs] = useState(loadSkatPrefs);
  const update = useCallback((p: Partial<SkatPrefs>) => {
    setPrefs((old) => {
      const n = { ...old, ...p };
      writeJson(PREFS_KEY, n);
      return n;
    });
  }, []);
  return [prefs, update];
}
