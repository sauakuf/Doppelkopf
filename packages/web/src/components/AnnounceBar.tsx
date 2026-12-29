import { useState } from 'react';
import { type AnnouncementLevel, type Party } from '@doppelkopf/engine';
import { type Prefs } from '../prefs';
import { announcementLabel } from '../labels';

export function AnnounceBar({
  mode,
  nextOnly = false,
  levels,
  party,
  disabled = false,
  onAnnounce,
}: {
  mode: Prefs['announceMode'];
  /** Nur die nächste erlaubte Stufe zeigen (die Stufen sind aufsteigend sortiert). */
  nextOnly?: boolean;
  levels: AnnouncementLevel[];
  party: Party;
  /** Gerade gesperrt: Die Knöpfe bleiben stehen, damit nichts springt, lassen sich aber nicht drücken. */
  disabled?: boolean;
  onAnnounce: (l: AnnouncementLevel) => void;
}) {
  const [open, setOpen] = useState(false);
  const row = (
    <div className="announce" role="group" aria-label="Ansagen">
      {(nextOnly ? levels.slice(0, 1) : levels).map((l) => (
        <button
          key={l}
          disabled={disabled}
          className={`ann ${l === 're-kontra' ? party : ''}`}
          onClick={() => {
            onAnnounce(l);
            setOpen(false);
          }}
        >
          {announcementLabel(l, party)}
        </button>
      ))}
      {mode === 'klappe' && <button onClick={() => setOpen(false)}>Abbrechen</button>}
    </div>
  );
  if (mode === 'zeile' || open) return row;
  return (
    <div className="announce">
      <button className="annopen" disabled={disabled} onClick={() => setOpen(true)} aria-expanded={false}>
        An- und Absagen
      </button>
    </div>
  );
}
