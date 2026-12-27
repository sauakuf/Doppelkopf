import { type ReactNode, createContext, useContext, useState } from 'react';
import { createPortal } from 'react-dom';
import { stopSpeaking } from '../speech';
import { Dialog } from './Dialog';

/** Die Einstellungen des Spiels, das gerade Pause hat: ob sie offen sind und wie man sie öffnet. */
export interface PauseSettings {
  open: boolean;
  show: () => void;
}

/** Am Doppelkopf-Tisch hält `GameScreen` die Einstellungen und reicht sie hierüber an den Pause-Knopf in seiner Kopfzeile. */
export const PauseSettingsCtx = createContext<PauseSettings | null>(null);

/**
 * Pause gegen Computer: Knopf für die Kopfzeile (neben dem Ton-Knopf) und ob gerade Pause ist.
 * Der Tisch reicht `paused` an die Computer und die Erinnerungen weiter. Online gibt es keine Pause, dort warten andere Menschen.
 * `settings`: die Einstellungen dieses Spiels; ohne Angabe gelten die aus `PauseSettingsCtx`.
 */
export function usePause(settings?: PauseSettings): { paused: boolean; pauseButton: ReactNode } {
  const [paused, setPaused] = useState(false);
  return { paused, pauseButton: <PauseButton paused={paused} setPaused={setPaused} settings={settings} /> };
}

function PauseButton({ paused, setPaused, settings }: { paused: boolean; setPaused: (on: boolean) => void; settings?: PauseSettings }) {
  const fromTable = useContext(PauseSettingsCtx);
  const s = settings ?? fromTable;
  const resume = () => setPaused(false);
  return (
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
      {/* Solange die Einstellungen offen sind, stehen sie anstelle der Pause; danach geht es hier weiter. */}
      {paused &&
        !s?.open &&
        createPortal(
          <Dialog title="Pause" onClose={resume}>
            <p>Die Computer warten, und du wirst nicht erinnert.</p>
            <div className="row end">
              {s && <button onClick={s.show}>Einstellungen</button>}
              <button className="primary" autoFocus onClick={resume}>
                Weiterspielen
              </button>
            </div>
          </Dialog>,
          document.body,
        )}
    </>
  );
}
