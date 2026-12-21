import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * Größe des Tischchats neben dem Tisch (ab 1001px Breite), gezogen an der oberen linken Ecke.
 * Gespeichert wird der Wunsch; wie viel davon gerade Platz hat, entscheidet das CSS
 * (`--chat-w` für die Seitenspalte, `--chat-h` für den Chat).
 */
export interface ChatSize {
  w: number;
  h: number;
}

const KEY = 'doppelkopf.chat-size.v1';
/** Pixel je Pfeiltaste. */
const STEP = 24;

export function parseChatSize(raw: string | null): ChatSize | null {
  try {
    const s = JSON.parse(raw ?? 'null') as Partial<ChatSize> | null;
    const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0 && n < 10_000;
    return s && ok(s.w) && ok(s.h) ? { w: s.w, h: s.h } : null;
  } catch {
    return null;
  }
}

/** Neue Größe, wenn die obere linke Ecke um (dx, dy) wandert: nach links und oben wird der Chat größer. */
export function dragSize(start: ChatSize, dx: number, dy: number): ChatSize {
  return { w: Math.max(1, Math.round(start.w - dx)), h: Math.max(1, Math.round(start.h - dy)) };
}

function load(): ChatSize | null {
  try {
    return parseChatSize(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

function save(s: ChatSize | null): void {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch {
    // ohne Speichern weiter
  }
}

const ARROWS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-STEP, 0],
  ArrowRight: [STEP, 0],
  ArrowUp: [0, -STEP],
  ArrowDown: [0, STEP],
};

/** Ziehen, Pfeiltasten und Doppelklick (zurück auf normal) für den Griff in der Ecke des Chats. */
export function useChatSize(box: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState<ChatSize | null>(load);
  const drag = useRef<{ x: number; y: number; start: ChatSize; moved: boolean } | null>(null);

  useLayoutEffect(() => {
    const root = document.documentElement.style;
    if (size) {
      root.setProperty('--chat-w', `${size.w}px`);
      root.setProperty('--chat-h', `${size.h}px`);
    }
    return () => {
      root.removeProperty('--chat-w');
      root.removeProperty('--chat-h');
    };
  }, [size]);

  /** Tatsächliche Größe auf dem Bildschirm. */
  const shown = (): ChatSize => {
    const r = box.current!.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height) };
  };
  const end = () => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    // Was über den freien Platz hinausging, nicht merken: Der nächste Zug beginnt an der sichtbaren Ecke.
    const s = shown();
    setSize(s);
    save(s);
  };

  const handle = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || !e.isPrimary) return;
      drag.current = { x: e.clientX, y: e.clientY, start: shown(), moved: false };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const d = drag.current;
      if (!d) return;
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (!d.moved && Math.hypot(dx, dy) < 3) return;
      d.moved = true;
      setSize(dragSize(d.start, dx, dy));
    },
    onPointerUp: end,
    onPointerCancel: end,
    onDoubleClick: () => {
      setSize(null);
      save(null);
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
      const a = ARROWS[e.key];
      if (!a) return;
      e.preventDefault();
      const s = dragSize(shown(), a[0], a[1]);
      setSize(s);
      save(s);
    },
  };
  return handle;
}

/** Hält eine Liste am Ende, wenn sie beim Größerwerden oder Umbrechen dort stand. */
export function useStickToEnd(list: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = list.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let atEnd = true;
    const onScroll = () => {
      atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 8;
    };
    const ro = new ResizeObserver(() => {
      if (atEnd) el.scrollTop = el.scrollHeight;
    });
    el.addEventListener('scroll', onScroll, { passive: true });
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', onScroll);
      ro.disconnect();
    };
  }, [list]);
}
