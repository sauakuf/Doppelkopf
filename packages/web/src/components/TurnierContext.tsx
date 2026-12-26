import { createContext, useContext } from 'react';

/** Öffnet die Übersicht der Turniere oder gleich ein bestimmtes (setzt App.tsx). */
export const OpenTurniere = createContext<((id?: string) => void) | null>(null);

/** Der Tisch gehört zu einem Turnier: Nach der Runde geht es dorthin zurück, weitergespielt wird hier nicht. */
export const AtTurnier = createContext(false);

/** Wie einmal Geben beim Doppelkopf heißt: „Runde“, im Turnier „Spiel“, denn dort ist eine Runde alles an einem Tisch. */
export const useDealWord = (): 'Runde' | 'Spiel' => (useContext(AtTurnier) ? 'Spiel' : 'Runde');

/** Menüpunkt „Turniere“, in jedem Spiel unter „Stammtische“. */
export function TurnierButton() {
  const open = useContext(OpenTurniere);
  return open && <button onClick={() => open()}>Turniere</button>;
}
