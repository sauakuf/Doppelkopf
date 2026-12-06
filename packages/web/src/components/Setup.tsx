import { useState } from 'react';
import { Dialog } from './Dialog';
import { loadArchive } from '../persist';

export function Setup({ onStart, onCancel }: { onStart: (name: string, rounds: number) => void; onCancel: () => void }) {
  const [rounds, setRounds] = useState(4);
  const [archive] = useState(loadArchive);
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
        <p className="small">Die laufende Runde wird dabei beendet. Gespeichert wird automatisch.</p>
        {archive.length > 0 && (
          <details>
            <summary>Frühere Runden ({archive.length})</summary>
            <ol className="archive">
              {archive.map((a, i) => (
                <li key={i}>
                  <span className="small">
                    {new Date(a.endedAt).toLocaleDateString('de-DE')} · {a.games} Spiele{a.endedEarly ? ', vorzeitig' : ''}
                  </span>
                  <span>
                    {a.players.map((p) => `${p.name} ${p.total > 0 ? '+' : ''}${p.total}`).join(' · ')}
                  </span>
                </li>
              ))}
            </ol>
          </details>
        )}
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
