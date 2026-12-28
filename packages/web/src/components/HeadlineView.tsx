import { useCallback, useEffect, useState } from 'react';
import type { SessionState } from '@doppelkopf/engine';
import { useAtTable } from '../at-table';
import { headlineImage, headlineText } from '../headline-image';
import { eveningHeadline } from '../evening-headline';
import { ownName } from '../profile-store';
import { type Past, loadPast } from '../stammtisch-form';
import { ImageDialog } from './ImageDialog';

/** Schlagzeile des Abends: Vorschau des Bildes, darunter teilen und speichern. */
export function HeadlineDialog({ session, onClose }: { session: SessionState; onClose: () => void }) {
  const me = ownName();
  const group = useAtTable()?.id;
  /** Frühere Partien am Stammtisch; undefined: noch unterwegs, so lange wird nicht gezeichnet. */
  const [past, setPast] = useState<(Past | null)[] | null | undefined>(group ? undefined : null);
  useEffect(() => {
    if (!group) return;
    let live = true;
    void loadPast(group, session).then((p) => live && setPast(p));
    return () => void (live = false);
  }, [group, session]);
  const draw = useCallback(() => (past === undefined ? new Promise<File>(() => undefined) : headlineImage(session, me, past)), [session, me, past]);
  return <ImageDialog title="Schlagzeile des Abends" alt={headlineText(session, me, past)} shareTitle={eveningHeadline(session, me, past).title} draw={draw} onClose={onClose} />;
}
