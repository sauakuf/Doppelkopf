import { createContext, useContext } from 'react';

/** Öffnet die Sammlung der Erfolge (setzt App.tsx). */
export const OpenErfolge = createContext<(() => void) | null>(null);

/** Menüpunkt „Erfolge“, in jedem Spiel. */
export function ErfolgeButton() {
  const open = useContext(OpenErfolge);
  return open && <button onClick={open}>Erfolge</button>;
}
