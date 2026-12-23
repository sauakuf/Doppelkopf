/** Bausteine der Übungsspiele: die Erklärung über der Hand und das Ende, in allen Spielen gleich. */
import type { ReactNode } from 'react';
import type { SingleGame } from './single';

/** Was ein Übungsspiel am normalen Tisch dazugibt. */
export interface Practice {
  hint: ReactNode;
  /** Vorgeschlagene Karten, werden hervorgehoben. */
  cards: string[];
  /** Steht am Ende statt „Nächstes Spiel“. */
  end: ReactNode;
}

export interface PracticeProps {
  /** Faktor für die Pausen der Computer. */
  tempo: number;
  paused: boolean;
  onExit: () => void;
}

export const PRACTICE_GAME: SingleGame = { title: 'Übungsspiel', endLabel: 'Zum richtigen Spiel' };

/** Erklärung; mit `onRead` wartet der Tisch auf „Weiter“. */
export function PracticeHint({ text, onRead }: { text: string; onRead?: () => void }) {
  if (!text) return null;
  return (
    <div className="hint practice-hint">
      <p role="status">{text}</p>
      {onRead && (
        <button className="primary" autoFocus onClick={onRead}>
          Weiter
        </button>
      )}
    </div>
  );
}

/** Rückblick nach dem Spiel, ein Absatz je Text. */
export function PracticeEnd({ texts, onExit, onAgain }: { texts: string[]; onExit: () => void; onAgain: () => void }) {
  return (
    <>
      {texts.map((t) => (
        <p key={t} className="small">
          {t}
        </p>
      ))}
      <div className="row">
        <button className="primary" autoFocus onClick={onExit}>
          {PRACTICE_GAME.endLabel}
        </button>
        <button onClick={onAgain}>Noch einmal</button>
      </div>
    </>
  );
}
