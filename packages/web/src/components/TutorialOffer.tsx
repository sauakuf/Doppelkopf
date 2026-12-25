import { useEffect } from 'react';
import { seenBefore, writeFlag } from '../storage';
import { Dialog } from './Dialog';

/** Angebot beim ersten Besuch, getrennt vom Tutorial selbst, damit dieses erst bei Bedarf geladen wird. */
const OFFER_KEY = 'doppelkopf.tutorialOffered';

/** Wurde das Tutorial in diesem Browser schon einmal angeboten? */
export const tutorialOffered = (): boolean => seenBefore(OFFER_KEY);

/** Beim ersten Besuch: Tutorial anbieten. */
export function TutorialOffer({ onStart, onSkip }: { onStart: () => void; onSkip: () => void }) {
  useEffect(() => writeFlag(OFFER_KEY, true), []);
  return (
    <Dialog title="Willkommen!" onClose={onSkip}>
      <p>Neu bei Doppelkopf? Das Tutorial erklärt die Karten und führt dich durch zwei Übungsspiele. Danach kommen Sonderspiele wie Hochzeit und Solo. Es dauert etwa 20 Minuten.</p>
      <div className="row end">
        <button onClick={onSkip}>Ich kenne die Regeln</button>
        <button className="primary" autoFocus onClick={onStart}>
          Tutorial starten
        </button>
      </div>
    </Dialog>
  );
}
