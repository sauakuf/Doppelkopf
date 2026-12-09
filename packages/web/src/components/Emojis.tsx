import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { QUICK_EMOJIS } from '../net/protocol';

/** Je Teilnehmer das zuletzt geschickte Schnell-Emoji; n zählt hoch, damit dasselbe Emoji erneut erscheint. */
export type EmojiMap = Record<number, { e: string; n: number }>;

export const EmojiContext = createContext<EmojiMap>({});

export const addEmoji = (m: EmojiMap | undefined, player: number, e: string): EmojiMap => ({ ...m, [player]: { e, n: (m?.[player]?.n ?? 0) + 1 } });

/** Kurz eingeblendetes Emoji neben dem Namen eines Teilnehmers. */
export function SeatEmoji({ player }: { player: number | undefined }) {
  const all = useContext(EmojiContext);
  const x = player == null ? undefined : all[player];
  const [shown, setShown] = useState<{ e: string; n: number } | null>(null);
  useEffect(() => {
    if (!x) return;
    setShown(x);
    const t = setTimeout(() => setShown(null), 4000);
    return () => clearTimeout(t);
  }, [x?.n, x?.e]);
  if (!shown) return null;
  return (
    <span key={shown.n} className="seat-emoji" role="img" aria-label={`Emoji ${shown.e}`}>
      {shown.e}
    </span>
  );
}

/** Knopf mit Auswahl der Schnell-Emojis. */
export function EmojiButton({ onPick }: { onPick: (e: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (ev: PointerEvent) => !ref.current?.contains(ev.target as Node) && setOpen(false);
    const esc = (ev: KeyboardEvent) => ev.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div className="emoji-pick" ref={ref}>
      <button className="icon" aria-label="Emoji schicken" aria-expanded={open} title="Emoji schicken" onClick={() => setOpen((o) => !o)}>
        🙂
      </button>
      {open && (
        <div className="emoji-grid" role="menu">
          {QUICK_EMOJIS.map((e) => (
            <button
              key={e}
              role="menuitem"
              onClick={() => {
                onPick(e);
                setOpen(false);
              }}
            >
              {e}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
