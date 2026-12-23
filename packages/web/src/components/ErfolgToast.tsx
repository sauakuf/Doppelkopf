import { useEffect, useState } from 'react';
import { ERFOLGE, RARITY_LABEL } from '../erfolge';
import { initErfolge } from '../erfolge-log';
import { type Unlock, onUnlock, syncSoon } from '../erfolge-store';
import { ErfolgCard } from './ErfolgCard';

const SHOW_MS = 8000;

/** Einblendung oben am Bildschirm, wenn eine Karte dazukommt; mehrere nacheinander. */
export function ErfolgToast({ onOpen }: { onOpen: () => void }) {
  const [queue, setQueue] = useState<(Unlock | number)[]>([]);
  useEffect(() => {
    // Karten von früher oder von anderen Geräten nur zählen, nicht einzeln zeigen.
    const off = onUnlock((u, past) => setQueue((q) => [...q, ...(past ? [u.length] : u)]));
    initErfolge();
    syncSoon();
    return off;
  }, []);
  const now = queue[0];
  const next = () => setQueue((q) => q.slice(1));
  useEffect(() => {
    if (now === undefined) return;
    const t = setTimeout(next, SHOW_MS);
    return () => clearTimeout(t);
  }, [queue]);
  const e = typeof now === 'object' ? ERFOLGE.find((x) => x.id === now.id) : undefined;
  return (
    <div role="status">
      {now !== undefined && (
        <div className="ek-toast" key={queue.length}>
          {typeof now === 'object' && e ? (
            <>
              <ErfolgCard e={e} tier={now.tier} />
              <span className="ek-toast-text">
                <b>{now.tier ? 'Neue Stufe' : 'Neue Karte'}: {e.name}</b>
                <span>
                  {RARITY_LABEL[e.tiers[now.tier]![1]]}. {e.text(e.tiers[now.tier]![0])}.
                </span>
              </span>
            </>
          ) : (
            <span className="ek-toast-text">
              <b>{now === 1 ? 'Eine Karte' : `${String(now)} Karten`} für deine Sammlung</b>
              <span>Aus deinen bisherigen Spielen.</span>
            </span>
          )}
          <span className="ek-toast-tools">
            <button
              className="primary"
              onClick={() => {
                setQueue([]);
                onOpen();
              }}
            >
              Ansehen
            </button>
            <button onClick={next}>Schließen</button>
          </span>
        </div>
      )}
    </div>
  );
}
