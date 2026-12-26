import type { ReactNode } from 'react';

/**
 * „Etwas anderes spielen“ in der Abrechnung und am Rundenende: Der Dialog verdeckt die Kopfzeile, deshalb stehen die Wege zu
 * den anderen Spielen, Spielarten und Einstellungen auch hier. `folded`: zugeklappt, solange die Runde noch läuft.
 */
export function AfterRound({ children, folded, onSettings }: { /** Knöpfe zu anderen Spielen und Spielarten (App.tsx). */ children?: ReactNode; folded?: boolean; onSettings: () => void }) {
  const title = 'Etwas anderes spielen';
  const buttons = (
    <div className="row">
      {children}
      <button onClick={onSettings}>Einstellungen</button>
    </div>
  );
  if (!children) return buttons;
  if (folded)
    return (
      <details className="after-round">
        <summary>{title}</summary>
        <p className="small">Deine Runde bleibt gespeichert.</p>
        {buttons}
      </details>
    );
  return (
    <section className="after-round" aria-label={title}>
      <h3>{title}</h3>
      {buttons}
    </section>
  );
}
