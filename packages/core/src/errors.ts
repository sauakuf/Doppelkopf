/** Eine Aktion verstößt gegen die Spielregeln. Gemeinsam für alle Spiele, damit `instanceof` überall gilt. */
export class IllegalActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IllegalActionError';
  }
}

/** Tiefe Kopie über JSON: Spielzustände bestehen nur aus JSON-Daten. */
export const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Zufälliges Element (für Bots). */
export const pick = <T>(items: readonly T[], rng: () => number): T => items[Math.floor(rng() * items.length)]!;
