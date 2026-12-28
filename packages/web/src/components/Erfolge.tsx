import { useEffect, useState } from 'react';
import { ERFOLGE, type Erfolg, GROUPS, reached } from '../erfolge';
import { initErfolge } from '../erfolge-log';
import { erfolgeAccount, loadErfolge, markSeen, syncErfolge } from '../erfolge-store';
import { Dialog } from './Dialog';
import { ErfolgCard } from './ErfolgCard';
import { ErfolgStufen } from './ErfolgDetail';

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
  if (open)
    return (
      <Dialog title={open.name} onClose={() => setOpen(null)}>
        <ErfolgStufen e={open} d={d} />
        <div className="row end">
          <button className="primary" onClick={() => setOpen(null)}>
            Zurück zur Sammlung
          </button>
        </div>
      </Dialog>
    );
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
            : 'Die Karten liegen nur auf diesem Gerät. Mit einem Spielerkonto („Mein Profil“ → „Konto“) sind sie auf allen Geräten gleich.'}{' '}
        Tutorial, Blatt des Tages und nachgespielte Blätter zählen nicht mit, nur der Tagessieger. Nichts gewinnen kannst du auch, wenn du selbst falsch bedient hast, ein Computer für dich gespielt hat oder es eine Revanche war.
      </p>
      <div className="row end sticky-foot">
        <button className="primary" onClick={onClose}>
          Schließen
        </button>
      </div>
    </Dialog>
  );
}
