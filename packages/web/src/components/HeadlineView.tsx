import { useEffect, useState } from 'react';
import type { SessionState } from '@doppelkopf/engine';
import { headlineImage, headlineText } from '../headline-image';
import { eveningHeadline } from '../evening-headline';
import { Dialog } from './Dialog';
import { canShareImage, saveImage, shareImage } from './Share';

/** Schlagzeile des Abends: Vorschau des Bildes, darunter teilen und speichern. */
export function HeadlineDialog({ session, onClose }: { session: SessionState; onClose: () => void }) {
  // Vorab gezeichnet: Das Teilen-Menü öffnet sich im Browser nur direkt nach dem Tippen.
  const [image, setImage] = useState<{ file: File; url: string } | null>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    let live = true;
    let url = '';
    headlineImage(session).then(
      (file) => live && setImage({ file, url: (url = URL.createObjectURL(file)) }),
      (e: unknown) => live && setMsg(`Das Bild ließ sich nicht erzeugen: ${e instanceof Error ? e.message : String(e)}`),
    );
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [session]);
  const run = async (what: () => Promise<string>, failed: string) => {
    try {
      setMsg(await what());
    } catch (e) {
      setMsg(`${failed}: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  const shareable = image && canShareImage(image.file);
  return (
    <Dialog title="Schlagzeile des Abends" wide onClose={onClose}>
      {image ? <img className="headline-image" src={image.url} alt={headlineText(session)} /> : !msg && <p>Das Bild wird gezeichnet …</p>}
      <p className="small" role="status">
        {msg}
      </p>
      <div className="row end">
        <button onClick={onClose}>Zurück</button>
        {image && (
          <button className={shareable ? '' : 'primary'} onClick={() => void run(async () => `Gespeichert: ${await saveImage(image.file)}`, 'Speichern ging nicht')}>
            Bild speichern
          </button>
        )}
        {shareable && (
          <button className="primary" onClick={() => void run(() => shareImage(image.file, eveningHeadline(session).title).then(() => ''), 'Teilen ging nicht')}>
            Bild teilen
          </button>
        )}
      </div>
    </Dialog>
  );
}
