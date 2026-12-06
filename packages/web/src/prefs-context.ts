import { createContext } from 'react';
import { DEFAULT_PREFS, type Prefs } from './prefs';

/** Einstellungen des Spielers für alle Bausteine der Oberfläche. */
export const PrefsCtx = createContext<Prefs>(DEFAULT_PREFS);
