import { useEffect, useState } from 'react';
import { markSeen } from '../erfolge-store';
import { Dialog } from './Dialog';
import { ErfolgCard } from './ErfolgCard';
import { unseenCards } from './ErfolgeButton';

/** Die neuen Karten, eine nach der anderen aufgedeckt. */
export function NeueErfolge({ onAll, onClose }: { onAll: () => void; onClose: () => void }) {
  const [cards] = useState(unseenCards);
  useEffect(() => markSeen(), []);
  return (
    <Dialog title={cards.length === 1 ? 'Neuer Erfolg' : 'Neue Erfolge'} wide onClose={onClose}>
      <ul className="ek-reveal">
        {cards.map(({ e, tier }, i) => (
          <li key={e.id} style={{ animationDelay: `${Math.min(i, 8) * 0.18}s` }}>
            <ErfolgCard e={e} tier={tier} />
          </li>
        ))}
      </ul>
      <div className="row end sticky-foot">
        <button onClick={onAll}>Ganze Sammlung</button>
        <button className="primary" onClick={onClose}>
          Schließen
        </button>
      </div>
    </Dialog>
  );
}
