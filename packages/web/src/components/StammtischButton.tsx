import { createContext, useContext } from 'react';
import { TurnierButton } from './TurnierContext';

/** Öffnet die Übersicht der eigenen Stammtische (setzt App.tsx). */
export const OpenStammtische = createContext<(() => void) | null>(null);

/** Menüpunkte „Stammtische“ und „Turniere“, in jedem Spiel neben „Online spielen“. */
export function StammtischButton() {
  const open = useContext(OpenStammtische);
  return (
    <>
      {open && <button onClick={open}>Stammtische</button>}
      <TurnierButton />
    </>
  );
}
