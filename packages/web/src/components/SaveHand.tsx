import { useEffect, useRef, useState } from 'react';
import type { AnyGame } from '../games/saved/types';
import { anySaved, handsAccount, removeHand, saveHand, savedId } from '../saved-hands-store';

/** Knopf nach dem Spiel: das genaue Spiel merken, um es später noch einmal zu spielen. Noch einmal tippen nimmt es wieder heraus. */
export function SaveHandButton({ game }: { game: () => AnyGame | Promise<AnyGame> }) {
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
        const { id: now, where, error } = await saveHand(await game());
        const place = where === 'server' ? 'Auf dem Server gespeichert' : handsAccount() ? `Vorerst auf diesem Gerät gespeichert (${error ?? 'Server nicht erreichbar'})` : 'Auf diesem Gerät gespeichert';
        setId(now);
        setNote(`${place}. Nochmal spielen: Zahnrad → „Üben“ → „Gespeicherte Blätter“. Wähle den Knopf noch einmal, um es wieder zu entfernen.`);
      }
    } catch (e) {
      setNote((e as Error).message);
      setFailed(true);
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
