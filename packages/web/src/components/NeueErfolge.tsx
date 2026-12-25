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
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 1.5L21 6.8V17.2L12 22.5L3 17.2V6.8Z" />
        <path d="M12 7L13.5 10.2L17 10.7L14.5 13.1L15.1 16.6L12 14.9L8.9 16.6L9.5 13.1L7 10.7L10.5 10.2Z" fill="currentColor" stroke="none" />
      </svg>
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
