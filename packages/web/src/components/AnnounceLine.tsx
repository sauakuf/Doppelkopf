import type { AnnouncementReview } from '@doppelkopf/engine';
import { announceGain, announceMain } from '../review';

/** Hinweis zu einer fehlenden oder zu mutigen Ansage. */
export function AnnounceLine({ x }: { x: AnnouncementReview }) {
  return (
    <>
      <b>Ansage, Stich {x.trick}:</b> {announceMain(x)} {announceGain(x)}
    </>
  );
}
