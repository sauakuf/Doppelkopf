import { useRef } from 'react';
import { moveTo } from './sort';

/**
 * Umsortieren per Ziehen mit Maus, Finger oder Stift. Jedes ziehbare Element trägt
 * `data-drag-id`; beim Ziehen wird die Liste laufend neu geordnet. `wasDrag()` sagt
 * dem Klick-Handler, ob gerade gezogen statt getippt wurde.
 */
export function useDragReorder(ids: readonly string[], onReorder: (next: string[]) => void) {
  const state = useRef<{ id: string; x: number; y: number; moved: boolean; order: string[]; slop: number } | null>(null);
  const dragged = useRef(false);

  const handlers = (id: string) => ({
    'data-drag-id': id,
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      state.current = { id, x: e.clientX, y: e.clientY, moved: false, order: ids.slice(), slop: e.pointerType === 'mouse' ? 8 : 18 };
      dragged.current = false;
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const s = state.current;
      if (!s) return;
      if (!s.moved && Math.hypot(e.clientX - s.x, e.clientY - s.y) < s.slop) return;
      s.moved = true;
      dragged.current = true;
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-drag-id]');
      const target = el?.dataset.dragId;
      if (!target || target === s.id || !s.order.includes(target)) return;
      s.order = moveTo(s.order, s.id, target);
      onReorder(s.order);
    },
    onPointerUp: () => {
      state.current = null;
    },
    onPointerCancel: () => {
      state.current = null;
    },
  });

  /** true, wenn die letzte Geste ein Ziehen war (dann den Klick ignorieren). */
  const wasDrag = () => {
    const d = dragged.current;
    dragged.current = false;
    return d;
  };
  return { handlers, wasDrag };
}
