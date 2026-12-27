import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { parseJson, readText, writeJson } from './storage';

/**
 * Größe des Tischchats neben dem Tisch (ab 1001px Breite), gezogen an der oberen linken Ecke.
 * Gespeichert wird der Wunsch; wie viel davon gerade Platz hat, entscheidet das CSS
 * (`--chat-w` für die Seitenspalte, `--chat-h` für den Chat). Der Tisch behält dabei immer Platz und Größe:
 * Breiter als die Spalte (`data-chat-wide`) legt sich der Chat über den Tisch und rückt über die eigenen
 * Karten (`--chat-lift`), damit man sie weiter spielen kann.
 */
export interface ChatSize {
  w: number;
  /** Von der Unterkante der Spalte aus, auch wenn der Chat über den eigenen Karten endet. */
  h: number;
}

const KEY = 'doppelkopf.chat-size.v1';
/** Ab hier gilt der Chat als breiter als die Seitenspalte (270px). */
const WIDE = 285;
/** Pixel je Pfeiltaste. */
const STEP = 24;

export function parseChatSize(raw: string | null): ChatSize | null {
  const s = parseJson<Partial<ChatSize>>(raw);
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0 && n < 10_000;
  return s && ok(s.w) && ok(s.h) ? { w: s.w, h: s.h } : null;
}

/** Neue Größe, wenn die obere linke Ecke um (dx, dy) wandert: nach links und oben wird der Chat größer. */
export function dragSize(start: ChatSize, dx: number, dy: number): ChatSize {
  return { w: Math.max(1, Math.round(start.w - dx)), h: Math.max(1, Math.round(start.h - dy)) };
}

const load = () => parseChatSize(readText(KEY));
const save = (s: ChatSize | null) => writeJson(KEY, s);

const ARROWS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-STEP, 0],
  ArrowRight: [STEP, 0],
  ArrowUp: [0, -STEP],
  ArrowDown: [0, STEP],
};

/** Ziehen, Pfeiltasten und Doppelklick (zurück auf normal) für den Griff in der Ecke des Chats. */
export function useChatSize(box: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState<ChatSize | null>(load);
  const wide = !!size && size.w >= WIDE;
  const drag = useRef<{ x: number; y: number; start: ChatSize; moved: boolean } | null>(null);

  useLayoutEffect(() => {
    const root = document.documentElement.style;
    if (size) {
      root.setProperty('--chat-w', `${size.w}px`);
      root.setProperty('--chat-h', `${size.h}px`);
    }
    document.documentElement.toggleAttribute('data-chat-wide', wide);
    return () => {
      document.documentElement.removeAttribute('data-chat-wide');
      root.removeProperty('--chat-w');
      root.removeProperty('--chat-h');
    };
  }, [size, wide]);
  // Höhe des eigenen Bereichs unten am Tisch. Er wird je nach Lage neu aufgebaut, deshalb nach jedem Zeichnen nachsehen.
  const own = useRef<{ el: Element; ro: ResizeObserver } | null>(null);
  useLayoutEffect(() => {
    const el = wide ? document.querySelector<HTMLElement>('.table > .me') : null;
    if (own.current?.el === el) return;
    own.current?.ro.disconnect();
    own.current = null;
    if (!el || typeof ResizeObserver === 'undefined') return void document.documentElement.style.removeProperty('--chat-lift');
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty('--chat-lift', `${el.offsetHeight + 8}px`));
    ro.observe(el);
    own.current = { el, ro };
  });
  useEffect(
    () => () => {
      own.current?.ro.disconnect();
      own.current = null;
      document.documentElement.style.removeProperty('--chat-lift');
    },
    [],
  );

  /** Tatsächliche Größe auf dem Bildschirm. */
  const shown = (): ChatSize => {
    const r = box.current!.getBoundingClientRect();
    const bottom = box.current!.parentElement!.getBoundingClientRect().bottom;
    return { w: Math.round(r.width), h: Math.round(bottom - r.top) };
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
