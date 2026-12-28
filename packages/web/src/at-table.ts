/** An welchem Stammtisch man gerade sitzt: Sein Name und Aussehen gelten für die ganze Seite, bis man geht. */
import { useLayoutEffect, useSyncExternalStore } from 'react';
import type { TableLook } from './net/table-look';

export interface AtTable {
  /** Gruppe, für Anfragen mit dem eigenen Konto. */
  id?: string;
  name: string;
  look?: TableLook;
}

let at: AtTable | null = null;
const listeners = new Set<() => void>();
const get = () => at;
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export function setAtTable(t: AtTable | null): void {
  // Jeder Spielstand bringt das Aussehen neu mit; nur echte Änderungen zählen.
  if (JSON.stringify(t) === JSON.stringify(at)) return;
  at = t;
  listeners.forEach((l) => l());
}

export const useAtTable = (): AtTable | null => useSyncExternalStore(subscribe, get, get);

/** Meldet den Stammtisch, solange der Baustein zu sehen ist. */
export function useSitAt(t: AtTable | null | undefined): void {
  useLayoutEffect(() => setAtTable(t ? { ...(t.id ? { id: t.id } : {}), name: t.name, ...(t.look ? { look: t.look } : {}) } : null));
  useLayoutEffect(() => () => setAtTable(null), []);
}
