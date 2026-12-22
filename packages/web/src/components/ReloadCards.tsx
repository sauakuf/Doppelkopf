import { useEffect, useRef, useState } from 'react';
import type { OnlineSession } from './Online';

/** Als Gastgeber neu laden: Verbindung zum Server erneuern und allen den aktuellen Stand noch einmal schicken. */
export async function reloadAsHost(s: Extract<OnlineSession, { kind: 'host' }>): Promise<boolean> {
  // Klappt das Erneuern, schickt `onResume` den Stand an alle; sonst (direkte Verbindung) von hier aus.
  if (!(await s.endpoint.refresh?.())) s.room.resend();
  return true;
}

/** Kartenbilder, die beim ersten Laden fehlgeschlagen sind, noch einmal holen (sie wären sonst unsichtbar). */
export function reloadBrokenImages(root: ParentNode = document) {
  for (const img of root.querySelectorAll('img')) if (img.complete && img.naturalWidth === 0 && img.src) img.src = img.src;
}

const TEXT = { idle: 'Karten neu laden', busy: 'Karten werden neu geladen …', ok: 'Karten sind aktuell', fail: 'Der Tisch antwortet nicht. Bitte noch einmal versuchen.' } as const;

/** Knopf am Online-Tisch: den ganzen Spielstand neu holen, falls einmal eine Karte fehlt. */
export function ReloadCards({ onReload }: { onReload: () => Promise<boolean> }) {
  const [state, setState] = useState<keyof typeof TEXT>('idle');
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);
  useEffect(() => {
    if (state !== 'ok' && state !== 'fail') return;
    const id = setTimeout(() => setState('idle'), state === 'ok' ? 2000 : 5000);
    return () => clearTimeout(id);
  }, [state]);
  const run = async () => {
    if (state === 'busy') return;
    setState('busy');
    reloadBrokenImages();
    const ok = await onReload().catch(() => false);
    if (mounted.current) setState(ok ? 'ok' : 'fail');
  };
  return (
    <>
      <button className={`icon-btn reload-cards ${state}`} aria-label={TEXT.idle} title={TEXT.idle} aria-disabled={state === 'busy'} onClick={() => void run()}>
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {state === 'ok' ? <path d="M5 13l4.5 4.5L19 7" /> : <path d="M20 11a8 8 0 1 0-2.3 6.7M20 4v7h-7" />}
        </svg>
      </button>
      <span className={state === 'idle' ? 'sr-only' : 'reload-note'} role="status">
        {state === 'idle' ? '' : TEXT[state]}
      </span>
    </>
  );
}
