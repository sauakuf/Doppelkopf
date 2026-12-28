import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { parseJson, readText, writeJson } from './storage';

/**
 * Größe des Tischchats neben dem Tisch (ab 1001px Breite), gezogen an der oberen linken Ecke.
 * Gespeichert wird der Wunsch; wie viel davon gerade Platz hat, entscheidet das CSS
 * (`--chat-w` für die Seitenspalte, `--chat-h` für den Chat). Der Tisch behält dabei immer Platz und Größe:
 * Der Chat sitzt immer unten in der Ecke. Breiter als die Spalte (`data-chat-wide`) legt er sich über den Tisch,
 * höchstens bis an die eigenen Karten (`--chat-free`), damit man sie weiter spielen kann.
 */
export interface ChatSize {
  w: number;
  h: number;
}

/** v1 maß die Höhe breiter Chats anders (sie schwebten über den Karten) und gilt nicht mehr. */
const KEY = 'doppelkopf.chat-size.v2';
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
  // Wie breit der Chat werden darf, ohne die eigenen Karten zu verdecken. Es zählt, wie weit die Hand in dieser Lage schon
  // einmal reichte: Sonst würde der Chat mit jeder gelegten Karte breiter und beim nächsten Geben wieder schmaler.
  const reach = useRef({ key: '', right: 0 });
  const measure = useCallback(() => {
    const root = document.documentElement.style;
    const col = box.current?.parentElement;
    const hands = wide ? document.querySelector<HTMLElement>('.table > .me .hands') : null;
    if (!col || !hands) return void root.removeProperty('--chat-free');
    const edge = col.getBoundingClientRect().right;
    const key = `${hands.className} ${edge} ${window.innerHeight}`;
    if (reach.current.key !== key) reach.current = { key, right: 0 };
    for (const c of hands.querySelectorAll('.hand > .card:last-child')) reach.current.right = Math.max(reach.current.right, c.getBoundingClientRect().right);
    if (reach.current.right) root.setProperty('--chat-free', `${Math.floor(edge - reach.current.right - 12)}px`);
  }, [box, wide]);
  // Neue Karten kommen mit einem neuen Bild vom Tisch, eine andere Fenstergröße nicht.
  useLayoutEffect(measure);
  useEffect(() => {
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure]);
  useEffect(() => () => void document.documentElement.style.removeProperty('--chat-free'), []);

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

  const reset = () => {
    setSize(null);
    save(null);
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
    onDoubleClick: reset,
    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
      const a = ARROWS[e.key];
      if (!a) return;
      e.preventDefault();
      const s = dragSize(shown(), a[0], a[1]);
      setSize(s);
      save(s);
    },
  };
  return { handle, /** Zurück zur normalen Größe; fehlt, solange sie gilt. */ reset: size ? reset : undefined };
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
