import { type ReactNode, useEffect, useRef, useState } from 'react';
import { isMuted, setMuted } from '../notify';
import { GearIcon } from './icons';
import { SpeakerIcon } from './SpeakerIcon';

/** Ton schnell aus- und wieder einschalten (Ansagen, Erinnerungen), ohne die Einstellungen zu ändern. */
export function MuteButton() {
  const [on, setOn] = useState(isMuted);
  return (
    <button
      className={`mute${on ? ' on' : ''}`}
      aria-pressed={on}
      aria-label={on ? 'Ton einschalten' : 'Ton stummschalten'}
      title={on ? 'Ton ist aus. Klicken zum Einschalten.' : 'Ton stummschalten'}
      onClick={() => {
        setMuted(!on);
        setOn(!on);
      }}
    >
      <SpeakerIcon muted={on} />
    </button>
  );
}

/** Zahnrad in der Kopfzeile: oben „Einstellungen“, darunter seltene Aktionen (Neue Runde, Online, Teilen …). */
export function GearMenu({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false;
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);
  return (
    <details className="gear" ref={ref}>
      <summary aria-label="Menü und Einstellungen" title="Menü und Einstellungen">
        <GearIcon />
      </summary>
      <div
        className="gear-pop"
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('button') && ref.current) ref.current.open = false;
        }}
      >
        {children}
      </div>
    </details>
  );
}
