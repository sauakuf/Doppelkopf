import { useState } from 'react';
import { type AnnouncementLevel, type Party } from '@doppelkopf/engine';
import { type Prefs } from '../prefs';
import { announcementLabel } from '../labels';

export function AnnounceBar({
  mode,
  levels,
  party,
  onAnnounce,
}: {
  mode: Prefs['announceMode'];
  levels: AnnouncementLevel[];
  party: Party;
  onAnnounce: (l: AnnouncementLevel) => void;
}) {
  const [open, setOpen] = useState(false);
  const row = (
    <div className="announce" role="group" aria-label="Ansagen">
      {levels.map((l) => (
        <button
          key={l}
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
      <button className="annopen" onClick={() => setOpen(true)} aria-expanded={false}>
        An- und Absagen
      </button>
    </div>
  );
}
