/**
 * Aussehen je Spiel: Hintergrund, Kartenbild, Rückseite, Blatt und Kartengröße gelten zunächst für alle Spiele. Jede davon
 * lässt sich auf „nur für dieses Spiel“ umstellen; dann steht der eigene Wert des Spiels hier, sonst gilt der gemeinsame
 * aus `prefs.ts` bzw. `skat-prefs.ts`.
 */
import { useLayoutEffect, useSyncExternalStore } from 'react';
import type { GameChoice } from './games/skat/skat-prefs';
import { savedStore } from './storage';

export const LOOK_KEYS = ['theme', 'fourColor', 'cardBack', 'deck', 'cardSize'] as const;
export type LookKey = (typeof LOOK_KEYS)[number];
/** Eigene Werte eines Spiels, ungeprüft: Geprüft wird beim Zusammenführen mit den gemeinsamen. */
export type Look = Partial<Record<LookKey, string | boolean>>;
export type OwnLooks = Partial<Record<GameChoice, Look>>;

const LOOK_GAMES: readonly GameChoice[] = ['doppelkopf', 'skat', 'bauernskat', 'schafkopf', 'maumau', 'stiche', 'schwimmen', 'romme', 'dog'];

function cleanLooks(raw: unknown): OwnLooks {
  const all = (raw && typeof raw === 'object' ? raw : {}) as Record<string, Record<string, unknown> | null | undefined>;
  const out: OwnLooks = {};
  for (const g of LOOK_GAMES) {
    const own = LOOK_KEYS.flatMap((k) => {
      const v = all[g]?.[k];
      return typeof v === 'string' || typeof v === 'boolean' ? [[k, v] as const] : [];
    });
    if (own.length) out[g] = Object.fromEntries(own);
  }
  return out;
}

export const lookStore = savedStore('doppelkopf.look.v1', cleanLooks);

// --- Welches Spiel gerade zu sehen ist ---------------------------------------

let shown: GameChoice = 'doppelkopf';
const listeners = new Set<() => void>();
export const shownGame = (): GameChoice => shown;
export function setShownGame(g: GameChoice): void {
  if (g === shown) return;
  shown = g;
  listeners.forEach((l) => l());
}
const subscribeShown = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Meldet, welches Spiel zu sehen ist; `null`: Das weiß erst ein Baustein weiter innen (Mitspieler am Online-Tisch). */
export function useShowGame(g: GameChoice | null): void {
  useLayoutEffect(() => {
    if (g) setShownGame(g);
  }, [g]);
}

export const useShownGame = (): GameChoice => useSyncExternalStore(subscribeShown, shownGame, shownGame);
export const useLooks = (): OwnLooks => useSyncExternalStore(lookStore.subscribe, lookStore.get, lookStore.get);

const NONE: Look = {};
/** Eigene Werte des gezeigten Spiels. */
export const ownLook = (): Look => lookStore.get()[shown] ?? NONE;
export function useOwnLook(): Look {
  const game = useShownGame();
  return useLooks()[game] ?? NONE;
}

// --- Ändern --------------------------------------------------------------------

/** Eigenen Wert des gezeigten Spiels setzen; `undefined`: Es gilt wieder der gemeinsame. */
export function setOwnLook(key: LookKey, value: string | boolean | undefined): void {
  const all = lookStore.get();
  lookStore.set({ ...all, [shown]: { ...all[shown], [key]: value } });
}

/** Schreibt, was das gezeigte Spiel selbst bestimmt, dorthin und liefert den Rest für die gemeinsamen Einstellungen. */
export function takeOwn<T extends object>(change: T): Partial<T> {
  const own = ownLook();
  const mine = Object.entries(change).filter(([k]) => own[k as LookKey] !== undefined);
  if (!mine.length) return change;
  const all = lookStore.get();
  lookStore.set({ ...all, [shown]: { ...own, ...Object.fromEntries(mine) } });
  return Object.fromEntries(Object.entries(change).filter(([k]) => own[k as LookKey] === undefined)) as Partial<T>;
}

/** In allen Spielen wieder den gemeinsamen Wert nehmen. */
export function dropOwn(key: LookKey): void {
  lookStore.set(Object.fromEntries(Object.entries(lookStore.get()).map(([g, look]) => [g, { ...look, [key]: undefined }])));
}
