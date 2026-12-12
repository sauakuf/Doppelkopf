import { useEffect, useRef } from 'react';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/**
 * Modaler Dialog auf einem „Spielzettel“. Mit `onClose` schließt ihn auch die Escape-Taste.
 * Barrierefrei: Der Fokus springt beim Öffnen in den Dialog, bleibt mit Tab darin und kehrt danach zurück.
 */
export function Dialog({ title, children, wide, onClose, onBack }: { title: string; children: React.ReactNode; wide?: boolean; onClose?: () => void; onBack?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!onClose) return;
    // Escape geht auf einer Unterseite erst zurück, sonst schließt es.
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (onBack ? onBack() : onClose());
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, onBack]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    if (ref.current && !ref.current.contains(document.activeElement)) ref.current.focus({ preventScroll: true });
    return () => {
      if (before && document.contains(before)) before.focus({ preventScroll: true });
    };
  }, []);
  const trap = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab' || !ref.current) return;
    const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null);
    if (items.length === 0) return;
    const first = items[0]!;
    const last = items[items.length - 1]!;
    if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
  return (
    <div className="scrim">
      <div ref={ref} tabIndex={-1} onKeyDown={trap} className={`dialog ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <h2>
          {onBack && (
            <button className="dialog-back" onClick={onBack} aria-label="Zurück">
              ‹
            </button>
          )}
          {title}
        </h2>
        {children}
      </div>
    </div>
  );
}
