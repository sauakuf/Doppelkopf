import { useCallback } from 'react';
import type { SessionState } from '@doppelkopf/engine';
import { headlineImage, headlineText } from '../headline-image';
import { eveningHeadline } from '../evening-headline';
import { ownName } from '../profile-store';
import { ImageDialog } from './ImageDialog';

/** Schlagzeile des Abends: Vorschau des Bildes, darunter teilen und speichern. */
export function HeadlineDialog({ session, onClose }: { session: SessionState; onClose: () => void }) {
  const me = ownName();
  const draw = useCallback(() => headlineImage(session, me), [session, me]);
  return <ImageDialog title="Schlagzeile des Abends" alt={headlineText(session, me)} shareTitle={eveningHeadline(session, me).title} draw={draw} onClose={onClose} />;
}
