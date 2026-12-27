import { useEffect, useRef, useState } from 'react';
import { type CeremonyPlayer, createStage, placed, type Stage } from '../ceremony';

/** So lange überspringt nichts: Ein Doppelklick auf „Zum Endstand“ soll die Siegerehrung nicht gleich beenden. */
const GUARD_MS = 600;

/** Siegerehrung über dem ganzen Fenster. Endet von selbst, mit Klick, Eingabe oder Escape. */
export function Ceremony({ players, headline, onDone }: { players: CeremonyPlayer[]; headline: string; onDone: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [crowned, setCrowned] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;
  // Online kommt der Tisch als neues Objekt an; die laufende Siegerehrung beginnt deshalb nicht von vorn.
  const [rows] = useState(() => placed(players));
  const started = useRef(0);
  const over = useRef(false);
  const finish = () => {
    if (over.current) return;
    over.current = true;
    done.current();
  };
  const skip = () => {
    if (performance.now() - started.current > GUARD_MS) finish();
  };

  useEffect(() => {
    started.current = performance.now();
    button.current?.focus({ preventScroll: true });
    const el = canvas.current!;
    const g = el.getContext('2d');
    if (!g) return finish();
    let stage: Stage;
    const resize = () => {
      const { clientWidth: w, clientHeight: h } = el;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
      stage = createStage(rows, w, h, dpr);
    };
    resize();
    let t = 0;
    let last = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      // Im Hintergrund steht die Uhr, danach geht es an derselben Stelle weiter.
      t += Math.min(0.25, Math.max(0, now - last) / 1000);
      last = now;
      stage.draw(g, t);
      if (t > stage.timeline.winnerAt + 0.5) setCrowned(true);
      if (t >= stage.timeline.end) return finish();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    window.addEventListener('resize', resize);
    // Die Zahlen auf dem Treppchen sind vorgezeichnet: noch einmal, sobald die Schrift da ist.
    let gone = false;
    void document.fonts?.ready.then(() => !gone && resize());
    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
    };
  }, [rows]);

  return (
    <div
      className="ceremony"
      role="dialog"
      aria-modal="true"
      aria-label="Siegerehrung"
      onClick={skip}
      onKeyDown={(e) => {
        if (e.key === 'Escape') skip();
        // Der Knopf ist das einzige Ziel, der Fokus bleibt darauf.
        if (e.key === 'Tab') e.preventDefault();
      }}
    >
      <canvas ref={canvas} aria-hidden="true" />
      <p className="ceremony-title" role="status">
        {crowned && <span>{headline}</span>}
      </p>
      <button ref={button}>{crowned ? 'Zum Spielbericht' : 'Überspringen'}</button>
    </div>
  );
}
