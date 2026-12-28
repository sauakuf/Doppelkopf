import { type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { stopSpeaking } from '../speech';

/**
 * Pause gegen Computer: Knopf für die Kopfzeile (neben dem Ton-Knopf) und ob gerade Pause ist.
 * Der Tisch reicht `paused` an die Computer und die Erinnerungen weiter. Online gibt es keine Pause, dort warten andere Menschen.
 * Verdeckt ist nur der Tisch: Kopfzeile und Zahnrad-Menü gehen wie sonst auch. `resume` beendet die Pause, wenn man dort ein
 * neues Spiel beginnt.
 */
export function usePause(): { paused: boolean; resume: () => void; pauseButton: ReactNode } {
  const [paused, setPaused] = useState(false);
  return { paused, resume: () => setPaused(false), pauseButton: <PauseButton paused={paused} setPaused={setPaused} /> };
}

function PauseButton({ paused, setPaused }: { paused: boolean; setPaused: (on: boolean) => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!paused) return;
    const header = ref.current?.closest('header');
    if (!header) return;
    // Auch mit Tastatur und Bildschirmleser ist der Tisch nicht erreichbar, die Kopfzeile schon.
    const table = [...(header.parentElement?.children ?? [])].filter((x) => x !== header);
    header.classList.add('on-break');
    for (const x of table) x.setAttribute('inert', '');
    // Escape gilt zuerst dem, was über der Pause liegt. In der Capture-Phase, also bevor ein Dialog sich damit schließt.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('[aria-modal="true"]')) return;
      const menu = header.querySelector<HTMLDetailsElement>('details.gear[open]');
      if (menu) menu.open = false;
      else setPaused(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      header.classList.remove('on-break');
      for (const x of table) x.removeAttribute('inert');
      window.removeEventListener('keydown', onKey, true);
    };
  }, [paused, setPaused]);
  return (
    <>
      <button
        ref={ref}
        className="icon-btn"
        aria-label="Pause"
        aria-pressed={paused}
        title={paused ? 'Weiterspielen' : 'Pause: Die Computer warten, bis du weiterspielst'}
        onClick={() => {
          if (!paused) stopSpeaking();
          setPaused(!paused);
        }}
      >
        <svg className="mute-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M8.5 5.5v13M15.5 5.5v13" strokeWidth="3" />
        </svg>
      </button>
      {paused &&
        createPortal(
          <div className="scrim break">
            <div className="dialog" role="dialog" aria-label="Pause">
              <h2>Pause</h2>
              <p>Die Computer warten, und du wirst nicht erinnert.</p>
              <div className="row end">
                <button className="primary" autoFocus onClick={() => setPaused(false)}>
                  Weiterspielen
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
