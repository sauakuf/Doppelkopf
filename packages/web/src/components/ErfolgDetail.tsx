import { useEffect, useState } from 'react';
import { ERFOLGE, type Erfolg, type ErfolgeData, RARITY_LABEL, reached } from '../erfolge';
import { loadErfolge, markSeen } from '../erfolge-store';
import { shortDateTime } from '../format';
import { Dialog } from './Dialog';
import { ErfolgCard } from './ErfolgCard';

/** Eine Karte groß, mit Fortschritt und allen Stufen. */
export function ErfolgStufen({ e, d }: { e: Erfolg; d: ErfolgeData }) {
  return (
    <>
      <div className="ek-detail">
        <ErfolgCard e={e} tier={reached(d, e) - 1} value={e.value(d)} />
        <ul>
          {e.tiers.map(([n, rarity], i) => {
            const at = d.got[`${e.id}:${i}`];
            return (
              <li key={rarity} className={at === undefined ? '' : 'got'}>
                <b className={`ek-chip r-${rarity}`}>{RARITY_LABEL[rarity]}</b>
                <span>{e.text(n)}</span>
                <span className="small">{at === undefined ? 'noch offen' : `erreicht ${shortDateTime(new Date(at).toISOString())}`}</span>
              </li>
            );
          })}
        </ul>
      </div>
      {e.note && <p className="small">{e.note}</p>}
    </>
  );
}

/** Die eben eingeblendeten Karten (`ErfolgToast`), eine nach der anderen zum Blättern. */
export function ErfolgDetail({ ids, onAll, onClose }: { ids: readonly string[]; onAll: () => void; onClose: () => void }) {
  const [d] = useState(() => loadErfolge().data);
  const [i, setI] = useState(0);
  const e = ERFOLGE.find((x) => x.id === ids[i])!;
  // Nur was wirklich zu sehen war, gilt als angesehen; der Rest bleibt am Spielende unter „neue Erfolge“.
  useEffect(() => markSeen(e.id), [e.id]);
  return (
    <Dialog title={e.name} onClose={onClose}>
      {ids.length > 1 && (
        <div className="ek-pager">
          <button disabled={i === 0} onClick={() => setI(i - 1)}>
            Vorige
          </button>
          <span aria-live="polite">
            {i + 1} von {ids.length} neuen Erfolgen
          </span>
          <button disabled={i === ids.length - 1} onClick={() => setI(i + 1)}>
            Nächste
          </button>
        </div>
      )}
      <ErfolgStufen e={e} d={d} />
      <div className="row end sticky-foot">
        <button onClick={onAll}>Ganze Sammlung</button>
        <button className="primary" onClick={onClose}>
          Schließen
        </button>
      </div>
    </Dialog>
  );
}
