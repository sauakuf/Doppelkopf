/**
 * Speicher des Browsers (localStorage, sessionStorage) ohne Abstürze: Ist er gesperrt oder voll oder steht
 * etwas Kaputtes darin, geht es ohne gespeicherte Werte weiter.
 */
type Area = 'localStorage' | 'sessionStorage';

export function readText(key: string, area: Area = 'localStorage'): string | null {
  try {
    return globalThis[area].getItem(key);
  } catch {
    return null;
  }
}

/** Text speichern; `null` löscht den Eintrag. */
export function writeText(key: string, value: string | null, area: Area = 'localStorage'): void {
  try {
    if (value === null) globalThis[area].removeItem(key);
    else globalThis[area].setItem(key, value);
  } catch {
    // Speicher voll oder gesperrt: ohne Speichern weiter.
  }
}

export function parseJson<T>(raw: string | null): T | null {
  try {
    return raw === null ? null : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
}

/** Gespeicherter Wert, ungeprüft: Er kann aus einer älteren Version stammen oder von Hand verändert sein. */
export const readJson = <T>(key: string): T | null => parseJson<T>(readText(key));

/** Als JSON speichern; `null` löscht den Eintrag. */
export const writeJson = (key: string, value: unknown): void => writeText(key, value === null ? null : JSON.stringify(value));

/** Merker, der gesetzt ist oder nicht. */
export const readFlag = (key: string): boolean => readText(key) === '1';
export const writeFlag = (key: string, on: boolean): void => writeText(key, on ? '1' : null);

/** Hinweis beim ersten Besuch: schon gezeigt? Lässt sich das nicht merken, gilt er als gezeigt, sonst käme er jedes Mal. */
export function seenBefore(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return true;
  }
}

export interface SavedStore<T> {
  get: () => T;
  set: (next: T) => void;
  subscribe: (l: () => void) => () => void;
}

/**
 * Gespeicherter Wert, den mehrere Bausteine teilen: Ändert ihn einer, sehen es alle sofort (`useSyncExternalStore`).
 * `clean` prüft, was gespeichert ist (`null`: noch nichts), und ersetzt Ungültiges.
 */
export function savedStore<T>(key: string, clean: (raw: unknown) => T): SavedStore<T> {
  let current: T;
  let text: string | null | undefined;
  const listeners = new Set<() => void>();
  return {
    get() {
      const now = readText(key);
      if (now !== text) {
        text = now;
        current = clean(parseJson(now));
      }
      return current;
    },
    set(next) {
      current = clean(next);
      writeJson(key, current);
      // Lässt sich nichts speichern, bleibt der alte Text stehen und die Änderung gilt bis zum Neuladen.
      text = readText(key);
      listeners.forEach((l) => l());
    },
    subscribe(l) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
  };
}
