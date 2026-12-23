import { useState } from 'react';
import type { AnyGame } from '../games/saved/types';
import { handsAccount, saveHand } from '../saved-hands-store';

/** Knopf nach dem Spiel: das genaue Spiel merken, um es später noch einmal zu spielen. */
export function SaveHandButton({ game }: { game: () => AnyGame | Promise<AnyGame> }) {
  const [state, setState] = useState<'neu' | 'läuft' | 'fertig'>('neu');
  const [note, setNote] = useState('');
  const save = async () => {
    setState('läuft');
    try {
      const { where, error } = await saveHand(await game());
      const place = where === 'server' ? 'Auf dem Server gespeichert' : handsAccount() ? `Vorerst auf diesem Gerät gespeichert (${error ?? 'Server nicht erreichbar'})` : 'Auf diesem Gerät gespeichert';
      setNote(`${place}. Nochmal spielen: Zahnrad → „Gespeicherte Blätter“.`);
      setState('fertig');
    } catch (e) {
      setNote((e as Error).message);
      setState('neu');
    }
  };
  return (
    <>
      {note && (
        <span className="small save-note" role="status">
          {note}
        </span>
      )}
      <button disabled={state !== 'neu'} onClick={() => void save()}>
        {state === 'fertig' ? 'Blatt gespeichert ✓' : 'Blatt speichern'}
      </button>
    </>
  );
}
