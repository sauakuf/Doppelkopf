import { useEffect } from 'react';

/** Knöpfe zum Durchklicken eines Spiels, auch mit den Pfeiltasten. `at`: Zug, `last`: letzter Zug. */
export function ReplayControls({ at, last, go, back, forward, unit = 'Stich' }: { at: number; last: number; go: (n: number) => void; /** Sprung zum vorigen und nächsten Stich. */ back: () => void; forward: () => void; /** Worüber `back` und `forward` springen. */ unit?: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' && at < last) go(at + 1);
      else if (e.key === 'ArrowLeft' && at > 0) go(at - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const first = at === 0;
  const end = at === last;
  return (
    <div className="row replay-controls" role="group" aria-label="Wiederholung steuern">
      <button onClick={() => go(0)} disabled={first} aria-label="Zum Anfang" title="Zum Anfang">
        ⏮
      </button>
      <button onClick={back} disabled={first} aria-label={`${unit} zurück`} title={`${unit} zurück`}>
        ⏪
      </button>
      <button onClick={() => go(at - 1)} disabled={first} aria-label="Zug zurück" title="Zug zurück">
        ◀
      </button>
      <button className="primary" onClick={() => go(at + 1)} disabled={end} aria-label="Nächster Zug" title="Nächster Zug">
        ▶
      </button>
      <button onClick={forward} disabled={end} aria-label={`${unit} vor`} title={`${unit} vor`}>
        ⏩
      </button>
      <button onClick={() => go(last)} disabled={end} aria-label="Zum Ende" title="Zum Ende">
        ⏭
      </button>
    </div>
  );
}
