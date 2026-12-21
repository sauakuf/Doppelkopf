import type { ArmutReview } from '@doppelkopf/engine';
import { armutGain, armutMain } from '../review';

/** Bewertung der Karten, die man bei einer Armut zurückgegeben hat. */
export function ArmutLine({ x }: { x: ArmutReview }) {
  return (
    <>
      <b>Armut-Rückgabe:</b> {armutMain(x)} {x.best && <span className="nowrap">{armutGain(x)}</span>}
    </>
  );
}
