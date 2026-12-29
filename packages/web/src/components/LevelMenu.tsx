import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useDismiss } from '../hooks';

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
  hints,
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
  /** Wie die Stärken spielen: erscheint neben dem Menü bei Maus oder Tastatur auf einer Stärke, beim Antippen nicht. */
  hints?: Record<L, string>;
  onPick: (level: L) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const close = () => {
    setOpen(false);
    setHint(null);
  };
  useDismiss(ref, open, close);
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
  const [hint, setHint] = useState<{ level: L; top: number } | null>(null);
  const hintId = useId();
  const hintBox = useRef<HTMLSpanElement>(null);
  // Neben die Zeile: rechts vom Menü, ohne Platz dort links, sonst darunter. Unten nie aus dem Bild.
  useLayoutEffect(() => {
    const box = hintBox.current;
    if (!hint || !box || !menu.current) return;
    const m = menu.current.getBoundingClientRect();
    const { clientWidth: vw, clientHeight: vh } = document.documentElement;
    const need = box.offsetWidth + 16;
    const side = m.right + need <= vw ? 'right' : m.left >= need ? 'left' : 'below';
    box.dataset.side = side;
    box.style.top = side === 'below' ? '' : `${Math.min(hint.top, vh - 8 - box.offsetHeight - m.top)}px`;
  }, [hint]);
  const showHint = (l: L, row: HTMLElement) => hints && setHint({ level: l, top: row.offsetTop });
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
        onClick={() => (open ? close() : setOpen(true))}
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
                close();
              }}
              aria-describedby={hint?.level === l ? hintId : undefined}
              onPointerEnter={(e) => e.pointerType === 'mouse' && showHint(l, e.currentTarget)}
              onPointerLeave={() => setHint(null)}
              onFocus={(e) => e.currentTarget.matches(':focus-visible') && showHint(l, e.currentTarget)}
              onBlur={() => setHint(null)}
            >
              {labels[l]}
              {l === level && l !== chosen && <span className="lvl-now"> (jetzt)</span>}
            </button>
          ))}
          <span className="lvl-menu-note">
            Gilt ab dem nächsten Geben. Das laufende Spiel spielt {name} {waiting ? `noch als „${labels[level]}“` : 'unverändert'} zu Ende.
          </span>
          {hint && hints && (
            <span className="lvl-hint" id={hintId} role="tooltip" ref={hintBox}>
              <b>{labels[hint.level]}</b>
              <span>{hints[hint.level]}</span>
            </span>
          )}
        </span>
      )}
    </span>
  );
}
