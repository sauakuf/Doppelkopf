import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { type SharedGame, decodeShared, describeShared, encodeShared } from '../share';
import { useFlash } from '../hooks';
import { Dialog } from './Dialog';

/** Knopf „Spiel teilen“: packt das Spiel in einen Code, mit einem Satz davor, worum es geht. */
export function ShareButton({ game, label = 'Spiel teilen' }: { game: () => SharedGame; label?: string }) {
  const text = async () => {
    const g = game();
    const code = await encodeShared(g);
    let intro = 'Doppelkopf-Spiel zum Nachspielen (Zahnrad → „Hilfe und mehr“ → „Spiel teilen oder einfügen“).';
    try {
      intro = describeShared(g);
    } catch {
      // Beschreibung ist nur Beiwerk
    }
    return `${intro}\n\n${code}`;
  };
  return <TextShareButton title="Spiel teilen" shareTitle="Doppelkopf-Spiel" label={label} text={text} />;
}

/** Wenn Teilen und Zwischenablage nicht gehen: Text zum Markieren und Kopieren zeigen. */
function CopyByHand({ title, text, onClose }: { title: string; text: string; onClose: () => void }) {
  return (
    <Dialog title={title} onClose={onClose}>
      <p>Markiere den Text und kopiere ihn:</p>
      <textarea className="code" readOnly rows={8} value={text} onFocus={(e) => e.currentTarget.select()} />
      <div className="row end">
        <button className="primary" onClick={onClose}>
          Fertig
        </button>
      </div>
    </Dialog>
  );
}

/** Wie ein Text beim Empfänger landete: über das Teilen-Menü (auch abgebrochen), in der Zwischenablage oder gar nicht. */
async function shareText(title: string, text: string): Promise<'geteilt' | 'kopiert' | 'ging nicht'> {
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ title, text });
      return 'geteilt';
    }
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return 'geteilt';
  }
  try {
    await navigator.clipboard.writeText(text);
    return 'kopiert';
  } catch {
    return 'ging nicht';
  }
}

/** Knopf, der einen Text über das Teilen-Menü des Handys weitergibt, sonst kopiert er ihn. Klappt beides nicht, steht er in einem Dialog `title` zum Markieren da. */
export function TextShareButton({ text, label, title, shareTitle = title }: { text: () => string | Promise<string>; label: string; title: string; shareTitle?: string }) {
  const [copied, setCopied] = useFlash(2500);
  const [fallback, setFallback] = useState<string | null>(null);
  const share = async () => {
    const t = await text();
    const how = await shareText(shareTitle, t);
    if (how === 'kopiert') setCopied('Kopiert');
    else if (how === 'ging nicht') setFallback(t);
  };
  return (
    <>
      <button onClick={() => void share()}>{copied ?? label}</button>
      {/* Außerhalb des Zahnrad-Menüs, das sich beim Antippen schließt. */}
      {fallback && createPortal(<CopyByHand title={title} text={fallback} onClose={() => setFallback(null)} />, document.body)}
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
  if (!isNative()) {
    downloadText(filename, text, type, bom);
    return 'Downloads';
  }
  const { path, where } = documentsPath(filename);
  await Filesystem.writeFile({ path, data: (bom ? '\ufeff' : '') + text, directory: Directory.Documents, encoding: Encoding.UTF8, recursive: true });
  return where;
}

/** Wohin eine Datei in den Apps gespeichert wird. */
function documentsPath(filename: string): { path: string; where: string } {
  return Capacitor.getPlatform() === 'ios' ? { path: filename, where: 'Dateien → Auf meinem iPhone → Doppelkopf' } : { path: `Doppelkopf/${filename}`, where: 'Dokumente/Doppelkopf' };
}

const isNative = () => {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
};

const base64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]!);
    r.onerror = () => reject(r.error ?? new Error('Bild nicht lesbar'));
    r.readAsDataURL(blob);
  });

/** Ob sich ein Bild hier direkt weitergeben lässt: in den Apps immer, im Browser nur mit passendem Teilen-Menü. */
export function canShareImage(file: File): boolean {
  try {
    return isNative() || !!navigator.canShare?.({ files: [file] });
  } catch {
    return false;
  }
}

/** Bild über das Teilen-Menü weitergeben. Abbrechen ist kein Fehler. Die Android-WebView kennt `navigator.share` nicht, deshalb in den Apps über das Plugin. */
export async function shareImage(file: File, title: string): Promise<void> {
  try {
    if (!isNative()) return await navigator.share({ files: [file], title });
    const { Share } = await import('@capacitor/share');
    const { uri } = await Filesystem.writeFile({ path: file.name, data: await base64(file), directory: Directory.Cache });
    await Share.share({ title, files: [uri] });
  } catch (e) {
    if (e instanceof Error && (e.name === 'AbortError' || e.message === 'Share canceled')) return;
    throw e;
  }
}

/** Bild speichern, an denselben Ort wie `saveFile`. Gibt zurück, wo es liegt. */
export async function saveImage(file: File): Promise<string> {
  if (!isNative()) {
    downloadBlob(file.name, file);
    return 'Downloads';
  }
  const { path, where } = documentsPath(file.name);
  await Filesystem.writeFile({ path, data: await base64(file), directory: Directory.Documents, recursive: true });
  return where;
}

/** Knopf „herunterladen“ mit kurzer Rückmeldung, wohin die Datei ging. */
export function DownloadButton({ filename, text, label, type, bom = true }: { filename: () => string; text: () => string; label: string; type?: string; /** Byte-Order-Mark voranstellen (Excel braucht sie für Umlaute). */ bom?: boolean }) {
  const [msg, setMsg] = useFlash(4000);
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
  downloadBlob(filename, new Blob([(bom ? '\ufeff' : '') + text], { type }));
}

function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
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
