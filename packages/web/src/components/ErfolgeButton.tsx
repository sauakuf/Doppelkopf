import { createContext, useContext } from 'react';

/** Öffnet die Sammlung der Erfolge oder nur die neuen Karten (setzt App.tsx). */
export const OpenErfolge = createContext<((what: 'alle' | 'neu') => void) | null>(null);

/** Menüpunkt „Erfolge“, in jedem Spiel. */
export function ErfolgeButton() {
  const open = useContext(OpenErfolge);
  return open && <button onClick={() => open('alle')}>Erfolge</button>;
}
