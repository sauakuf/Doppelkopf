import { type MouseEvent, type ReactNode, useState } from 'react';
import { createPortal } from 'react-dom';
import { Dialog } from './Dialog';

const TITLE = 'Etwas anderes spielen';

interface AfterRoundProps {
  /** Knöpfe zu anderen Spielen und Spielarten (App.tsx). */
  children?: ReactNode;
  onSettings: () => void;
}

/**
 * „Etwas anderes spielen“ am Spielende: Der Dialog verdeckt die Kopfzeile, deshalb stehen die Wege zu den anderen Spielen,
 * Spielarten und Einstellungen auch hier.
 */
export function AfterRound({ children, onSettings }: AfterRoundProps) {
  const buttons = (
    <div className="row">
      {children}
      <button onClick={onSettings}>Einstellungen</button>
    </div>
  );
  if (!children) return buttons;
  return (
    <section className="after-round" aria-label={TITLE}>
      <h3>{TITLE}</h3>
      {buttons}
    </section>
  );
}

/** Dasselbe in der Abrechnung, solange das Spiel noch läuft: ein Knopf neben „Nächste Runde“, der die Auswahl öffnet. */
export function AfterRoundButton({ children, onSettings }: AfterRoundProps) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  // Jede Wahl öffnet einen eigenen Dialog; die Auswahl läge sonst darüber.
  const closeOnPick = (e: MouseEvent) => (e.target as Element).closest('button') && close();
  return (
    <>
      <button aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {TITLE}
      </button>
      {open &&
        createPortal(
          <Dialog title={TITLE} onClose={close}>
            <p className="small">Dein Spiel bleibt gespeichert.</p>
            <div className="row" onClick={closeOnPick}>
              {children}
              <button onClick={onSettings}>Einstellungen</button>
            </div>
            <div className="row end">
              <button className="primary" onClick={close}>
                Zurück
              </button>
            </div>
          </Dialog>,
          document.body,
        )}
    </>
  );
}
