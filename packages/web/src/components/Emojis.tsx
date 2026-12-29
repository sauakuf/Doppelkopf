import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useDismiss } from '../hooks';
import { PrefsCtx } from '../prefs-context';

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

/** Knopf mit den Schnell-Emojis, die der Spieler in den Einstellungen gewählt hat. */
export function EmojiButton({ onPick }: { onPick: (e: string) => void }) {
  const { emojis } = useContext(PrefsCtx);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, open, () => setOpen(false));
  return (
    <div className="emoji-pick" ref={ref}>
      <button className="icon" aria-label="Emoji schicken" aria-expanded={open} title="Emoji schicken" onClick={() => setOpen((o) => !o)}>
        🙂
      </button>
      {open && (
        <div className="emoji-grid" role="menu">
          {emojis.map((e) => (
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
