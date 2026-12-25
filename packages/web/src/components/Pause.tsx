import { type ReactNode, useState } from 'react';
import { createPortal } from 'react-dom';
import { stopSpeaking } from '../speech';
import { Dialog } from './Dialog';

/**
 * Pause gegen Computer: Knopf für die Kopfzeile (neben dem Ton-Knopf) und ob gerade Pause ist.
 * Der Tisch reicht `paused` an die Computer und die Erinnerungen weiter. Online gibt es keine Pause, dort warten andere Menschen.
 */
export function usePause(): { paused: boolean; pauseButton: ReactNode } {
  const [paused, setPaused] = useState(false);
  const resume = () => setPaused(false);
  return {
    paused,
    pauseButton: (
      <>
        <button
          className="icon-btn"
          aria-label="Pause"
          title="Pause: Die Computer warten, bis du weiterspielst"
          onClick={() => {
            stopSpeaking();
            setPaused(true);
          }}
        >
          <svg className="mute-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M8.5 5.5v13M15.5 5.5v13" strokeWidth="3" />
          </svg>
        </button>
        {paused &&
          createPortal(
            <Dialog title="Pause" onClose={resume}>
              <p>Die Computer warten, und du wirst nicht erinnert.</p>
              <div className="row end">
                <button className="primary" autoFocus onClick={resume}>
                  Weiterspielen
                </button>
              </div>
            </Dialog>,
            document.body,
          )}
      </>
    ),
  };
}
