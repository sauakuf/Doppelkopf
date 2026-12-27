import { createContext, useContext } from 'react';
import { MenuItems, type MenuParts } from './HeaderTools';
import { AtTurnier } from './TurnierContext';

export interface StartControl {
  /** Die Startansicht ist offen: Es läuft kein Spiel, und keines wird vorgeschlagen. */
  open: boolean;
  /** Gerade an einem Online-Tisch: Dort lässt sich ein Spiel nicht unterbrechen, die anderen warten. */
  online: boolean;
  /** Zur Startansicht; ein Online-Tisch wird dabei verlassen. */
  show: () => void;
  /** Zurück an den Tisch, auch nach dem Start eines neuen Spiels. */
  hide: () => void;
}

/** Startansicht öffnen und schließen (setzt App.tsx). Fehlt, wo es sie nicht gibt, z. B. beim Blatt des Tages. */
export const StartCtx = createContext<StartControl | null>(null);

const NOWHERE: StartControl = { open: false, online: false, show: () => {}, hide: () => {} };
export const useStart = (): StartControl => useContext(StartCtx) ?? NOWHERE;

/**
 * Aufhören, ohne ein neues Spiel zu starten. Am Ende einer Partie „Fertig“. `later`: nach einem einzelnen Spiel mitten in der
 * Partie, nur gegen Computer; der Stand bleibt gespeichert.
 */
export function DoneButton({ later }: { later?: boolean }) {
  const start = useContext(StartCtx);
  // Im Turnier führt der Weg zurück zum Turnier.
  const atTurnier = useContext(AtTurnier);
  if (!start || atTurnier || (later && start.online)) return null;
  return (
    <button onClick={start.show} title={later ? 'Zur Startansicht. Dein Spiel bleibt gespeichert.' : 'Zur Startansicht, ohne ein neues Spiel zu starten'}>
      {later ? 'Später weiterspielen' : 'Fertig'}
    </button>
  );
}

/** Statt des Spieltischs, wenn gerade nichts gespielt wird: dieselben Punkte wie im Zahnrad-Menü. `table`: was von der letzten Partie noch da ist. */
export function StartPage({ table, menu }: { table: 'offen' | 'beendet' | null; menu: MenuParts & { gameCode?: () => Promise<string> } }) {
  const { hide } = useStart();
  return (
    <main className="start-page">
      <section className="start-card" aria-label="Startansicht">
        <h2>{table === 'offen' ? 'Dein Spiel ist gespeichert' : 'Gerade läuft kein Spiel'}</h2>
        {table === 'offen' && (
          <button className="primary start-resume" autoFocus onClick={hide}>
            Weiterspielen
          </button>
        )}
        <div className="start-menu">
          <MenuItems {...menu} />
        </div>
        {table === 'beendet' && (
          <button className="start-last" onClick={hide}>
            Letzten Endstand ansehen
          </button>
        )}
      </section>
    </main>
  );
}
