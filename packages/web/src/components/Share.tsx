import { useEffect, useState } from 'react';
import { type SharedGame, decodeShared, describeShared, encodeShared } from '../share';
import { Dialog } from './Dialog';

/**
 * Knopf „Spiel teilen“: packt das Spiel in einen Code und öffnet das Teilen-Menü des Handys,
 * sonst kopiert er den Code. Klappt beides nicht, steht der Code zum Markieren da.
 */
export function ShareButton({ game, label = 'Spiel teilen' }: { game: () => SharedGame; label?: string }) {
  const [state, setState] = useState<'idle' | 'copied'>('idle');
  const [fallback, setFallback] = useState<string | null>(null);
  useEffect(() => {
    if (state !== 'copied') return;
    const id = window.setTimeout(() => setState('idle'), 2500);
    return () => window.clearTimeout(id);
  }, [state]);
  const share = async () => {
    const g = game();
    const code = await encodeShared(g);
    let intro = 'Doppelkopf-Spiel zum Nachspielen (Zahnrad → „Spiel einfügen“).';
    try {
      intro = describeShared(g);
    } catch {
      // Beschreibung ist nur Beiwerk
    }
    const text = `${intro}\n\n${code}`;
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: 'Doppelkopf-Spiel', text });
        return;
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
    } catch {
      setFallback(text);
    }
  };
  return (
    <>
      <button onClick={() => void share()}>{state === 'copied' ? 'Kopiert' : label}</button>
      {fallback && (
        <Dialog title="Spiel teilen" onClose={() => setFallback(null)}>
          <p>Markiere den Text und kopiere ihn:</p>
          <textarea className="code" readOnly rows={6} value={fallback} onFocus={(e) => e.currentTarget.select()} />
          <div className="row end">
            <button className="primary" onClick={() => setFallback(null)}>
              Fertig
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

/** Geteiltes Spiel einfügen: von vorn mit denselben Karten oder ab der geteilten Stelle. */
export function ImportGame({ onLoad, onClose }: { onLoad: (g: SharedGame, mode: 'start' | 'here') => void; onClose: () => void }) {
  const [text, setText] = useState('');
  const [game, setGame] = useState<SharedGame | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    if (!text.trim()) {
      setGame(null);
      setError(null);
      return;
    }
    decodeShared(text).then(
      (g) => live && (setGame(g), setError(null)),
      (e: unknown) => live && (setGame(null), setError(e instanceof Error ? e.message : String(e))),
    );
    return () => {
      live = false;
    };
  }, [text]);
  const played = game ? game.actions.filter((a) => a.type === 'play').length : 0;
  const total = game ? game.hands.reduce((n, h) => n + h.length, 0) : 0;
  return (
    <Dialog title="Spiel einfügen" onClose={onClose}>
      <p>Füge die geteilte Nachricht ein (oder nur den Code, der mit „DOKO1:“ beginnt). Die laufende Runde wird dabei beendet.</p>
      <textarea className="code" rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="DOKO1:…" aria-label="Spielcode" />
      {error && <p className="small share-error">{error}</p>}
      {game && (
        <p className="small">
          {played === total ? 'Ein beendetes Spiel.' : `Gespielt sind ${played} von ${total} Karten.`} Du sitzt auf dem Platz dessen, der geteilt hat.
        </p>
      )}
      <div className="row end">
        <button onClick={onClose}>Abbrechen</button>
        <button disabled={!game} onClick={() => game && onLoad(game, 'start')}>
          Von vorn, gleiche Karten
        </button>
        <button className="primary" disabled={!game} onClick={() => game && onLoad(game, 'here')}>
          {played === total ? 'Ansehen' : 'Ab hier weiterspielen'}
        </button>
      </div>
    </Dialog>
  );
}
