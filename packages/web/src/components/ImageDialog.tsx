import { useEffect, useState } from 'react';
import { Dialog } from './Dialog';
import { canShareImage, saveImage, shareImage } from './Share';

/** Vorschau eines gezeichneten Bildes, darunter teilen und speichern. `draw` muss gleich bleiben, sonst wird neu gezeichnet. */
export function ImageDialog({ title, alt, shareTitle, draw, onClose }: { title: string; alt: string; shareTitle: string; draw: () => Promise<File>; onClose: () => void }) {
  // Vorab gezeichnet: Das Teilen-Menü öffnet sich im Browser nur direkt nach dem Tippen.
  const [image, setImage] = useState<{ file: File; url: string } | null>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    let live = true;
    let url = '';
    draw().then(
      (file) => live && setImage({ file, url: (url = URL.createObjectURL(file)) }),
      (e: unknown) => live && setMsg(`Das Bild ließ sich nicht erzeugen: ${e instanceof Error ? e.message : String(e)}`),
    );
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [draw]);
  const run = async (what: () => Promise<string>, failed: string) => {
    try {
      setMsg(await what());
    } catch (e) {
      setMsg(`${failed}: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  const shareable = image && canShareImage(image.file);
  return (
    <Dialog title={title} wide onClose={onClose}>
      {image ? <img className="headline-image" src={image.url} alt={alt} /> : !msg && <p>Das Bild wird gezeichnet …</p>}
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
          <button className="primary" onClick={() => void run(() => shareImage(image.file, shareTitle).then(() => ''), 'Teilen ging nicht')}>
            Bild teilen
          </button>
        )}
      </div>
    </Dialog>
  );
}
