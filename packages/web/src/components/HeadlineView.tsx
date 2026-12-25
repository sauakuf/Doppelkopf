import { useCallback } from 'react';
import type { SessionState } from '@doppelkopf/engine';
import { headlineImage, headlineText } from '../headline-image';
import { eveningHeadline } from '../evening-headline';
import { ImageDialog } from './ImageDialog';

/** Schlagzeile des Abends: Vorschau des Bildes, darunter teilen und speichern. */
export function HeadlineDialog({ session, onClose }: { session: SessionState; onClose: () => void }) {
  const draw = useCallback(() => headlineImage(session), [session]);
  return <ImageDialog title="Schlagzeile des Abends" alt={headlineText(session)} shareTitle={eveningHeadline(session).title} draw={draw} onClose={onClose} />;
}
