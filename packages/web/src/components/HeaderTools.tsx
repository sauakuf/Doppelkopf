import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { isMuted, setMuted } from '../notify';
import { FeedbackDialog } from './Feedback';
import { ErfolgeButton } from './ErfolgeButton';
import { GearIcon } from './icons';
import { KontoButton, ProfileButton } from './ProfileButton';
import { SpeakerIcon } from './SpeakerIcon';
import { StammtischButton } from './StammtischButton';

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

/** Was ein Spiel in das Zahnrad-Menü einsetzt. Reihenfolge und Gruppen sind überall gleich, ohne Inhalt fehlt ein Punkt. */
export interface MenuParts {
  /** Ganz oben: neues Spiel, am Online-Tisch die Punkte zum Tisch. */
  top?: ReactNode;
  /** „Mit anderen spielen“: Online spielen, Stammtische, Turniere. */
  onOnline?: () => void;
  /** Punkte unter „Üben“. */
  practice?: ReactNode;
  /** „Statistik“ unter „Mein Profil“, neben Profil und Erfolgen. */
  onStats?: () => void;
  onSettings: () => void;
  /** Punkte unter „Hilfe und mehr“, über „Fehler oder Wunsch melden“. */
  help?: ReactNode;
  /** Abgesetzt ganz unten: aufhören, Tisch verlassen. */
  end?: ReactNode;
}

type Group = 'together' | 'practice' | 'profile' | 'help';

/** Punkt im Zahnrad-Menü, der seine Unterpunkte an Ort und Stelle aufklappt. */
function MenuGroup({ label, open, onToggle, children }: { label: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  const id = useId();
  return (
    <>
      <button className="menu-group" aria-expanded={open} aria-controls={open ? id : undefined} onClick={onToggle}>
        {label}
      </button>
      {open && (
        <div className="menu-items" id={id} role="group" aria-label={label}>
          {children}
        </div>
      )}
    </>
  );
}

/**
 * Der Inhalt des Zahnrad-Menüs: höchstens sechs Punkte, Verwandtes klappt darunter auf (immer nur eine Gruppe).
 * `gameCode`: Spielcode, der sich einer Fehlermeldung beilegen lässt.
 */
export function MenuItems({ top, onOnline, practice, onStats, onSettings, help, end, gameCode }: MenuParts & { gameCode?: () => Promise<string> }) {
  const [feedback, setFeedback] = useState<{ place: string; gameCode?: () => Promise<string> } | null>(null);
  const [group, setGroup] = useState<Group | null>(null);
  const groupProps = (g: Group) => ({ open: group === g, onToggle: () => setGroup(group === g ? null : g) });
  // Welches Spiel offen ist, steht in der Überschrift der Kopfzeile.
  const openFeedback = () => setFeedback({ place: document.querySelector('header.bar h1')?.textContent ?? '', gameCode });
  return (
    <>
      {top}
      {onOnline && (
        <MenuGroup label="Mit anderen spielen" {...groupProps('together')}>
          <button onClick={onOnline}>Online spielen</button>
          <StammtischButton />
        </MenuGroup>
      )}
      {practice && (
        <MenuGroup label="Üben" {...groupProps('practice')}>
          {practice}
        </MenuGroup>
      )}
      <MenuGroup label="Mein Profil" {...groupProps('profile')}>
        <ProfileButton />
        <ErfolgeButton />
        {onStats && <button onClick={onStats}>Statistik</button>}
        <KontoButton />
      </MenuGroup>
      <button onClick={onSettings}>Einstellungen</button>
      <MenuGroup label="Hilfe und mehr" {...groupProps('help')}>
        {help}
        <button onClick={openFeedback}>Fehler oder Wunsch melden</button>
      </MenuGroup>
      {end && (
        <>
          <hr />
          {end}
        </>
      )}
      {feedback && createPortal(<FeedbackDialog {...feedback} onClose={() => setFeedback(null)} />, document.body)}
    </>
  );
}

/** Zahnrad in der Kopfzeile: klappt das Menü auf, jedes Mal mit geschlossenen Gruppen. */
export function GearMenu(menu: MenuParts & { gameCode?: () => Promise<string> }) {
  const [opened, setOpened] = useState(0);
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false;
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);
  return (
    <details className="gear" ref={ref} onToggle={(e) => e.currentTarget.open && setOpened((n) => n + 1)}>
      <summary aria-label="Menü und Einstellungen" title="Menü und Einstellungen">
        <GearIcon />
      </summary>
      <div
        className="gear-pop"
        onClick={(e) => {
          const button = (e.target as HTMLElement).closest('button');
          if (button && !button.classList.contains('menu-group') && ref.current) ref.current.open = false;
        }}
      >
        <MenuItems key={opened} {...menu} />
      </div>
    </details>
  );
}
