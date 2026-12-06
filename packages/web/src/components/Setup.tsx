import { useState } from 'react';
import { Dialog } from './Dialog';

export function Setup({ onStart, onCancel }: { onStart: (name: string, rounds: number) => void; onCancel: () => void }) {
  const [rounds, setRounds] = useState(4);
  return (
    <Dialog title="Neue Runde" onClose={onCancel}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onStart('Du', rounds);
        }}
      >
        <p>Du spielst gegen drei Computergegner. Eine Runde heißt: jeder gibt einmal, also 4 Spiele je Runde.</p>
        <label className="field">
          Runden
          <select value={rounds} onChange={(e) => setRounds(Number(e.target.value))}>
            {[4, 8, 16].map((n) => (
              <option key={n} value={n}>
                {n} ({n * 4} Spiele)
              </option>
            ))}
          </select>
        </label>
        <div className="row end">
          <button type="button" onClick={onCancel}>
            Abbrechen
          </button>
          <button className="primary" type="submit">
            Mischen und geben
          </button>
        </div>
      </form>
    </Dialog>
  );
}
