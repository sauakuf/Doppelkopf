import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * Spielstärke eines Computers neben seinem Namen: Antippen öffnet ein kleines Menü mit allen Stärken.
 * Die Wahl gilt erst ab dem nächsten Geben (sonst könnte man den Computer erst ein schweres Spiel
 * ansagen lassen und ihn danach schwächer stellen); bis dahin steht sie als „→ Neu“ daneben.
 */
export function LevelMenu<L extends string>({
  name,
  level,
  pending,
  levels,
  labels,
  onPick,
}: {
  /** Name des Computers (für die Beschriftung). */
  name: string;
  /** Stärke im laufenden Spiel. */
  level: L;
  /** Vorgemerkte Stärke für das nächste Geben. */
  pending?: L;
  levels: readonly L[];
  labels: Record<L, string>;
  onPick: (level: L) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  // Am Bildschirmrand (Handy) das Menü so weit schieben, dass es ganz zu sehen ist.
  const menu = useRef<HTMLSpanElement>(null);
  const [shift, setShift] = useState(0);
  useLayoutEffect(() => {
    if (!open || !menu.current) return setShift(0);
    const r = menu.current.getBoundingClientRect();
    const left = r.left - shift;
    const right = r.right - shift;
    const vw = document.documentElement.clientWidth;
    setShift(left < 8 ? 8 - left : right > vw - 8 ? vw - 8 - right : 0);
  }, [open]);
  const chosen = pending ?? level;
  const waiting = pending !== undefined && pending !== level;
  return (
    <span className="lvl-wrap" ref={ref}>
      <button
        type="button"
        className={`lvl lvl-btn ${waiting ? 'pending' : ''}`}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`Spielstärke von ${name}: ${labels[level]}${waiting ? `, ab dem nächsten Geben ${labels[pending!]}` : ''}. Ändern`}
        onClick={() => setOpen((o) => !o)}
      >
        {labels[level]}
        {waiting && <> → {labels[pending!]}</>}
        <span aria-hidden="true" className="lvl-caret">
          ▾
        </span>
      </button>
      {open && (
        <span className="lvl-menu" ref={menu} style={shift ? { marginLeft: shift } : undefined} role="group" aria-label={`Spielstärke von ${name}`}>
          <span className="lvl-menu-head">Spielstärke von {name}</span>
          {levels.map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={l === chosen}
              className={l === chosen ? 'on' : ''}
              onClick={() => {
                onPick(l);
                setOpen(false);
              }}
            >
              {labels[l]}
              {l === level && l !== chosen && <span className="lvl-now"> (jetzt)</span>}
            </button>
          ))}
          <span className="lvl-menu-note">
            Gilt ab dem nächsten Geben. Das laufende Spiel spielt {name} {waiting ? `noch als „${labels[level]}“` : 'unverändert'} zu Ende.
          </span>
        </span>
      )}
    </span>
  );
}
