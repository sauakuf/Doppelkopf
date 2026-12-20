import { type ComponentType, type ReactNode, Suspense, lazy } from 'react';

/**
 * Selten gebrauchte Teile (Tutorial, Online, Einstellungen, Statistik, Regeleditor) erst bei Bedarf laden.
 * Der Service Worker speichert alle Teile beim ersten Besuch mit, offline geht also nichts verloren.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyNamed<M extends Record<string, any>, K extends keyof M>(load: () => Promise<M>, name: K): M[K] {
  return lazy(() => load().then((m) => ({ default: m[name] as ComponentType<unknown> }))) as unknown as M[K];
}

/** Platzhalter, solange ein Teil lädt (meist nur Millisekunden). */
export function Loading({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) {
  return <Suspense fallback={fallback}>{children}</Suspense>;
}
