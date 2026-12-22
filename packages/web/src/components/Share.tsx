import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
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
    let intro = 'Doppelkopf-Spiel zum Nachspielen (Zahnrad → „Spiel teilen oder einfügen“).';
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
      {fallback && <CopyByHand title="Spiel teilen" text={fallback} rows={6} onClose={() => setFallback(null)} />}
    </>
  );
}

/** Wenn Teilen und Zwischenablage nicht gehen: Text zum Markieren und Kopieren zeigen. */
function CopyByHand({ title, text, rows, onClose }: { title: string; text: string; rows: number; onClose: () => void }) {
  return (
    <Dialog title={title} onClose={onClose}>
      <p>Markiere den Text und kopiere ihn:</p>
      <textarea className="code" readOnly rows={rows} value={text} onFocus={(e) => e.currentTarget.select()} />
      <div className="row end">
        <button className="primary" onClick={onClose}>
          Fertig
        </button>
      </div>
    </Dialog>
  );
}

/** Knopf, der einen fertigen Text teilt (Handy) oder kopiert; sonst zum Markieren anzeigt. */
export function TextShareButton({ text, label, title }: { text: () => string; label: string; title: string }) {
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState<string | null>(null);
  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 2500);
    return () => window.clearTimeout(id);
  }, [copied]);
  const share = async () => {
    const t = text();
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title, text: t });
        return;
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(t);
      setCopied(true);
    } catch {
      setFallback(t);
    }
  };
  return (
    <>
      <button onClick={() => void share()}>{copied ? 'Kopiert' : label}</button>
      {fallback && <CopyByHand title={title} text={fallback} rows={10} onClose={() => setFallback(null)} />}
    </>
  );
}

/**
 * Datei weitergeben: auf Handys über das Teilen-Menü (Mail, Messenger, Dateien), sonst als Download.
 * Gibt false zurück, wenn beides nicht ging.
 */
export async function shareFile(filename: string, text: string, type = 'text/csv'): Promise<boolean> {
  try {
    const file = new File(['\ufeff' + text], filename, { type });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: filename });
      return true;
    }
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return true;
  }
  try {
    downloadText(filename, text, `${type};charset=utf-8`);
    return true;
  } catch {
    return false;
  }
}

/** Ob das Teilen-Menü hier Dateien annimmt (sonst lohnt ein eigener Teilen-Knopf nicht). */
export function canShareFiles(): boolean {
  try {
    return !!navigator.canShare?.({ files: [new File([''], 'x.csv', { type: 'text/csv' })] });
  } catch {
    return false;
  }
}

/**
 * Datei wirklich speichern, ohne Teilen-Menü. Im Browser ein normaler Download; in der Android-/iOS-App
 * kann die WebView keine Downloads, dort landet die Datei im Ordner „Dokumente“ (Android) bzw. im
 * App-Ordner unter „Dateien → Auf meinem iPhone → Doppelkopf“ (iOS). Gibt zurück, wo sie liegt.
 */
export async function saveFile(filename: string, text: string, type = 'text/csv;charset=utf-8', bom = true): Promise<string> {
  let native = false;
  try {
    native = Capacitor.isNativePlatform();
  } catch {
    native = false;
  }
  if (!native) {
    downloadText(filename, text, type, bom);
    return 'Downloads';
  }
  const ios = Capacitor.getPlatform() === 'ios';
  const path = ios ? filename : `Doppelkopf/${filename}`;
  await Filesystem.writeFile({ path, data: (bom ? '\ufeff' : '') + text, directory: Directory.Documents, encoding: Encoding.UTF8, recursive: true });
  return ios ? 'Dateien → Auf meinem iPhone → Doppelkopf' : 'Dokumente/Doppelkopf';
}

/** Knopf „herunterladen“ mit kurzer Rückmeldung, wohin die Datei ging. */
export function DownloadButton({ filename, text, label, type, bom = true }: { filename: () => string; text: () => string; label: string; type?: string; /** Byte-Order-Mark voranstellen (Excel braucht sie für Umlaute). */ bom?: boolean }) {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!msg) return;
    const id = window.setTimeout(() => setMsg(null), 4000);
    return () => window.clearTimeout(id);
  }, [msg]);
  const save = async () => {
    try {
      const where = await saveFile(filename(), text(), type, bom);
      setMsg(`Gespeichert: ${where}`);
    } catch (e) {
      setMsg(`Speichern ging nicht: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  return (
    <>
      <button onClick={() => void save()}>{label}</button>
      {msg && (
        <span className="small" role="status">
          {msg}
        </span>
      )}
    </>
  );
}

/** Lädt einen Text als Datei herunter. */
function downloadText(filename: string, text: string, type = 'text/csv;charset=utf-8', bom = true) {
  const url = URL.createObjectURL(new Blob([(bom ? '\ufeff' : '') + text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Das eigene Spiel teilen (`game`) oder ein geteiltes einfügen: von vorn mit denselben Karten oder ab der geteilten Stelle. */
export function ShareOrImport({ game: own, onLoad, onClose }: { game: () => SharedGame; onLoad: (g: SharedGame, mode: 'start' | 'here') => void; onClose: () => void }) {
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
    <Dialog title="Spiel teilen oder einfügen" onClose={onClose}>
      <h3 className="sub">Teilen</h3>
      <p>Schick dein laufendes Spiel weiter, damit andere es nachspielen können.</p>
      <ShareButton game={own} label="Dieses Spiel teilen" />
      <h3 className="sub">Einfügen</h3>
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
