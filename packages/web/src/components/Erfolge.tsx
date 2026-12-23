import { useEffect, useState } from 'react';
import { ERFOLGE, type Erfolg, type ErfolgeData, GROUPS, RARITY_LABEL, reached } from '../erfolge';
import { initErfolge } from '../erfolge-log';
import { erfolgeAccount, loadErfolge, markSeen, syncErfolge } from '../erfolge-store';
import { shortDateTime } from '../format';
import { Dialog } from './Dialog';
import { ErfolgCard } from './ErfolgCard';

/** Sammlung der Erfolge: alle Karten, erreichte in Farbe; Antippen zeigt die Stufen. */
export function Erfolge({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState(initErfolge);
  const [unseen] = useState(() => new Set(state.unseen));
  const [open, setOpen] = useState<Erfolg | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [account] = useState(erfolgeAccount);
  useEffect(() => {
    let live = true;
    void syncErfolge().then((e) => {
      markSeen();
      if (!live) return;
      setState(loadErfolge());
      setError(e);
    });
    return () => {
      live = false;
    };
  }, []);
  const d = state.data;
  // Noch versteckte Karten stehen am Ende für sich: Schon ihre Gruppe würde etwas verraten.
  const secret = (e: Erfolg) => !!e.hidden && !reached(d, e);
  if (open) return <Detail e={open} d={d} onBack={() => setOpen(null)} />;
  const have = ERFOLGE.filter((e) => reached(d, e) > 0).length;
  return (
    <Dialog title="Erfolge" wide onClose={onClose}>
      <p>
        {have} von {ERFOLGE.length} Karten gesammelt. Die meisten gibt es in mehreren Stufen, von gewöhnlich bis legendär.
      </p>
      {GROUPS.map((g) => (
        <section key={g} className="erfolge" aria-label={g}>
          <h3>{g}</h3>
          <div className="ek-grid">
            {ERFOLGE.filter((e) => e.group === g && !secret(e)).map((e) => (
              <button key={e.id} className="ek-btn" onClick={() => setOpen(e)}>
                <ErfolgCard e={e} tier={reached(d, e) - 1} value={e.value(d)} />
                {unseen.has(e.id) && <span className="ek-new">Neu</span>}
              </button>
            ))}
          </div>
        </section>
      ))}
      {ERFOLGE.some(secret) && (
        <section className="erfolge" aria-label="Versteckt">
          <h3>Versteckt</h3>
          <div className="ek-grid">
            {ERFOLGE.filter(secret).map((e) => (
              <span key={e.id} className="ek-btn">
                <ErfolgCard e={e} tier={-1} />
              </span>
            ))}
          </div>
        </section>
      )}
      <p className="small">
        {error
          ? `Der Abgleich mit deinem Spielerkonto hat nicht geklappt: ${error}`
          : account
            ? `Gespeichert im Spielerkonto „${account.name}“ und auf allen Geräten gleich.`
            : 'Die Karten liegen nur auf diesem Gerät. Mit einem Spielerkonto (Statistik → Rangliste → Online) sind sie auf allen Geräten gleich.'}{' '}
        Tutorial, Blatt des Tages und nachgespielte Blätter zählen nicht mit, nur der Tagessieger.
      </p>
      <div className="row end sticky-foot">
        <button className="primary" onClick={onClose}>
          Schließen
        </button>
      </div>
    </Dialog>
  );
}

function Detail({ e, d, onBack }: { e: Erfolg; d: ErfolgeData; onBack: () => void }) {
  return (
    <Dialog title={e.name} onClose={onBack}>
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
      <div className="row end">
        <button className="primary" onClick={onBack}>
          Zurück zur Sammlung
        </button>
      </div>
    </Dialog>
  );
}
