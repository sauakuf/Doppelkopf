import { useContext, useEffect, useState } from 'react';
import { ERFOLGE, reached } from '../erfolge';
import { loadErfolge, markSeen, onUnseen } from '../erfolge-store';
import { Dialog } from './Dialog';
import { ErfolgCard } from './ErfolgCard';
import { OpenErfolge } from './ErfolgeButton';

const unseenCards = () => {
  const s = loadErfolge();
  return ERFOLGE.map((e) => ({ e, tier: reached(s.data, e) - 1 })).filter((x) => x.tier >= 0 && s.unseen.includes(x.e.id));
};

/** Am Spielende: Knopf zu den Karten, die seit dem letzten Ansehen dazugekommen sind. */
export function NeueErfolgeButton() {
  const open = useContext(OpenErfolge);
  const [n, setN] = useState(() => unseenCards().length);
  useEffect(() => onUnseen(() => setN(unseenCards().length)), []);
  if (!open || !n) return null;
  return (
    <button className="ek-open" onClick={() => open('neu')}>
      {n === 1 ? 'Neuen Erfolg ansehen' : `${n} neue Erfolge ansehen`}
    </button>
  );
}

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
