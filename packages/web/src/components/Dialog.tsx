import { useContext, useEffect, useLayoutEffect, useRef } from 'react';
import { PrefsCtx } from '../prefs-context';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/**
 * Modaler Dialog auf einem „Spielzettel“. Mit `onClose` schließt ihn auch die Escape-Taste.
 * Barrierefrei: Der Fokus springt beim Öffnen in den Dialog, bleibt mit Tab darin und kehrt danach zurück.
 */
export function Dialog({ title, badge, children, wide, onTable, onClose }: { title: string; /** Schmuck vor der Überschrift. */ badge?: React.ReactNode; children: React.ReactNode; /** Breiter; `broad`: fast das ganze Fenster am Computer. */ wide?: boolean | 'broad'; /** Statt auf Papier auf dem Hintergrund des Spiels, in dessen Farben. */ onTable?: boolean; onClose?: () => void }) {
  // Bei hohem Kontrast bleibt alles auf Papier.
  const { colorProfile } = useContext(PrefsCtx);
  const felt = onTable && colorProfile !== 'kontrast';
  const ref = useRef<HTMLDivElement>(null);
  // Schon beim Einbauen, nicht erst nach dem Zeichnen: Sonst ginge ein Escape verloren, das direkt nach dem Öffnen kommt.
  useLayoutEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    if (ref.current && !ref.current.contains(document.activeElement)) ref.current.focus({ preventScroll: true });
    return () => {
      // Hat der nächste Dialog den Fokus schon gesetzt, bleibt er dort.
      const free = !document.activeElement || document.activeElement === document.body;
      if (free && before && document.contains(before)) before.focus({ preventScroll: true });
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
      <div ref={ref} tabIndex={-1} onKeyDown={trap} className={`dialog ${wide === 'broad' ? 'broad' : wide ? 'wide' : ''} ${felt ? 'on-table' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <h2 className={badge ? 'with-badge' : undefined}>
          {badge}
          {title}
        </h2>
        {children}
      </div>
    </div>
  );
}
