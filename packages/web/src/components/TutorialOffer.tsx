import { useEffect } from 'react';
import { Dialog } from './Dialog';

/** Angebot beim ersten Besuch, getrennt vom Tutorial selbst, damit dieses erst bei Bedarf geladen wird. */
const OFFER_KEY = 'doppelkopf.tutorialOffered';

/** Wurde das Tutorial in diesem Browser schon einmal angeboten? */
export function tutorialOffered(): boolean {
  try {
    return localStorage.getItem(OFFER_KEY) === '1';
  } catch {
    return true;
  }
}

function markOffered(): void {
  try {
    localStorage.setItem(OFFER_KEY, '1');
  } catch {
    // ignorieren
  }
}

/** Beim ersten Besuch: Tutorial anbieten. */
export function TutorialOffer({ onStart, onSkip }: { onStart: () => void; onSkip: () => void }) {
  useEffect(markOffered, []);
  return (
    <Dialog title="Willkommen!" onClose={onSkip}>
      <p>Neu bei Doppelkopf? Das Tutorial erklärt die Karten und führt dich durch zwei Übungsspiele. Es dauert etwa 15 Minuten.</p>
      <div className="row end">
        <button onClick={onSkip}>Ich kenne die Regeln</button>
        <button className="primary" autoFocus onClick={onStart}>
          Tutorial starten
        </button>
      </div>
    </Dialog>
  );
}
