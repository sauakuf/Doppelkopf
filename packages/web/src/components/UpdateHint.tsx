import { useState } from 'react';
import { usePwa } from '../pwa';
import { Dialog } from './Dialog';

/**
 * Knopf „Update“ neben der Rundenanzeige, sobald eine neue Version bereitliegt. Am eigenen Tisch lädt er sie
 * gleich (der Spielstand ist gespeichert), am Online-Tisch erklärt er nur, dass das nach dem Spiel geht.
 */
export function UpdateHint() {
  const { updateReady, onlineTable, applyUpdate } = usePwa();
  const [open, setOpen] = useState(false);
  if (!updateReady) return null;
  return (
    <>
      <button className="update-hint" title="Neue Version verfügbar" onClick={() => (onlineTable ? setOpen(true) : applyUpdate())}>
        Update
      </button>
      {open && (
        <Dialog title="Neue Version verfügbar" onClose={() => setOpen(false)}>
          <p>Spielt euer Spiel ruhig zu Ende. Wenn du den Online-Tisch danach verlässt, tippe noch einmal auf „Update“, dann wird die neue Version geladen.</p>
          <div className="row end">
            <button className="primary" onClick={() => setOpen(false)}>
              Verstanden
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
