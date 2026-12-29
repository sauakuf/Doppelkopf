import { useEffect, useRef, useState } from 'react';
import type { HandMark, Kept } from '../hand-mark';
import type { AnyGame } from '../games/saved/types';
import { anySaved, handsAccount, removeHand, saveHand, savedId } from '../saved-hands-store';

/** Knopf nach dem Spiel: das genaue Spiel merken, um es später noch einmal zu spielen. Noch einmal tippen nimmt es wieder heraus. */
export function SaveHandButton({ game, kept }: { game: () => AnyGame | Promise<AnyGame>; /** Vor dem Spiel vorgemerkt und eben von selbst gespeichert. */ kept?: Kept | null }) {
  /** Kennung des gespeicherten Blatts; null: nicht gespeichert. */
  const [id, setId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [failed, setFailed] = useState(false);
  const touched = useRef(false);
  const noteRef = useRef<HTMLSpanElement>(null);

  // Schon gespeichert, etwa beim zweiten Blick auf dieselbe Abrechnung?
  useEffect(() => {
    if (!anySaved()) return;
    let open = true;
    void (async () => savedId(await game()))().then(
      (found) => open && !touched.current && setId(found),
      () => {}, // Lässt sich nicht speichern: Das sagt der Knopf beim Tippen.
    );
    return () => void (open = false);
  }, []);

  const showSaved = ({ id: now, where, error }: Exclude<Kept, { failed: string }>) => {
    const place = where === 'server' ? 'Auf dem Server gespeichert' : handsAccount() ? `Vorerst auf diesem Gerät gespeichert (${error ?? 'Server nicht erreichbar'})` : 'Auf diesem Gerät gespeichert';
    setId(now);
    setNote(`${place}. Nochmal spielen: Zahnrad → „Üben“ → „Gespeicherte Blätter“. Wähle den Knopf noch einmal, um es wieder zu entfernen.`);
  };
  const showFailed = (message: string) => {
    setNote(message);
    setFailed(true);
  };
  useEffect(() => {
    if (!kept || touched.current) return;
    if ('failed' in kept) showFailed(kept.failed);
    else showSaved(kept);
  }, [kept]);

  // Der Hinweis steht unter den Knöpfen, auf dem Handy vielleicht außerhalb des Bildes. Eine Fehlermeldung muss man sehen.
  useEffect(() => {
    if (failed) noteRef.current?.scrollIntoView({ block: 'nearest' });
  }, [failed, note]);

  const toggle = async () => {
    touched.current = true;
    setBusy(true);
    setFailed(false);
    try {
      if (id) {
        const tries = await removeHand(id);
        setId(null);
        setNote(`Blatt entfernt.${tries ? ' Wählst du den Knopf gleich noch einmal, ist es mit allen Versuchen wieder da.' : ''}`);
      } else {
        showSaved(await saveHand(await game()));
      }
    } catch (e) {
      showFailed((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <>
      {note && (
        <span ref={noteRef} className="small save-note" role="status">
          {note}
        </span>
      )}
      <button className="save-hand" aria-pressed={!!id} disabled={busy} onClick={() => void toggle()}>
        <span aria-hidden={!id || undefined}>Blatt gespeichert ✓</span>
        <span aria-hidden={!!id || undefined}>Blatt speichern</span>
      </button>
    </>
  );
}

/** Lesezeichen neben dem eigenen Namen, bis die erste Karte liegt: das Blatt vormerken (oder doch nicht). */
export function HandMarkButton({ mark, onToggle }: { mark: HandMark; onToggle: () => void }) {
  return (
    <button className="icon hand-mark" aria-label="Blatt nach dem Spiel speichern" aria-pressed={mark.marked} title={mark.marked ? 'Vorgemerkt: Das Blatt wird nach dem Spiel gespeichert' : 'Blatt nach dem Spiel speichern'} onClick={onToggle}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill={mark.marked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
        <path d="M6 3h12v18l-6-4.5L6 21z" />
      </svg>
    </button>
  );
}
