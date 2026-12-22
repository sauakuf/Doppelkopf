import { createContext, useContext } from 'react';

/** Öffnet die Übersicht der eigenen Stammtische (setzt App.tsx). */
export const OpenStammtische = createContext<(() => void) | null>(null);

/** Menüpunkt „Stammtische“, in jedem Spiel neben „Online spielen“. */
export function StammtischButton() {
  const open = useContext(OpenStammtische);
  return open && <button onClick={open}>Stammtische</button>;
}
