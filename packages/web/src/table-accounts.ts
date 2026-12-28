/** Mitspieler mit Spielerkonto am Online-Tisch, für den Erfolg „Gute Gesellschaft“. */
import { createContext } from 'react';
import { loadAccount } from './account';
import { textId } from './year';

/** Kürzel der anderen am Tisch, die ein Spielerkonto haben. */
export const AccountsContext = createContext<readonly string[]>([]);

/** Kürzel des eigenen Kontos: aus der öffentlichen Konto-Nummer, nie aus dem Anmeldecode. */
export function ownAccountTag(): string | undefined {
  const a = loadAccount();
  return a ? textId(a.id) : undefined;
}

/** Die anderen am Tisch: ohne Teilnehmer `me` und ohne das eigene Konto auf einem zweiten Gerät. */
export function otherAccounts(tags: readonly (string | null)[] | undefined, me: number): string[] {
  const own = ownAccountTag();
  return (tags ?? []).filter((t, i): t is string => !!t && i !== me && t !== own);
}
