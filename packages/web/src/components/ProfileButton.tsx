import { createContext, useContext } from 'react';

/** Öffnet das eigene Spielerprofil (setzt App.tsx). */
export const OpenProfile = createContext<(() => void) | null>(null);

/** Menüpunkt „Profil ansehen“ im Zahnrad unter „Mein Profil“, in jedem Spiel und auch am Online-Tisch. */
export function ProfileButton() {
  const open = useContext(OpenProfile);
  return open && <button onClick={open}>Profil ansehen</button>;
}

/** Öffnet das Spielerkonto (setzt App.tsx). */
export const OpenKonto = createContext<(() => void) | null>(null);

/** Menüpunkt „Konto“ daneben: Anmeldecode, An- und Abmelden. */
export function KontoButton() {
  const open = useContext(OpenKonto);
  return open && <button onClick={open}>Konto</button>;
}
