import { createContext, useContext } from 'react';
import { DEFAULT_PREFS, type Prefs } from './prefs';

/** Einstellungen des Spielers für alle Bausteine der Oberfläche. */
export const PrefsCtx = createContext<Prefs>(DEFAULT_PREFS);

/** Einstellungen ändern (aus App), damit z. B. der Tisch die Einstellungen selbst öffnen kann. */
export const PrefsUpdateCtx = createContext<(p: Partial<Prefs>) => void>(() => {});
export const usePrefsUpdate = () => useContext(PrefsUpdateCtx);
