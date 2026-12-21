import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReservationReview } from '@doppelkopf/engine';
import { ChoiceLine } from '../src/components/Replay';

const base: ReservationReview = { played: 'gesund', best: 'kreuz', playedPts: 0.42, bestPts: 3.16, playedWin: 0.55, bestWin: 0.81 };
const text = (x: Partial<ReservationReview>) => renderToStaticMarkup(<ChoiceLine x={{ ...base, ...x }} />).replace(/<[^>]+>/g, '');

describe('Hinweis zur Spielwahl', () => {
  it('besser ein Solo', () => {
    expect(text({})).toBe('Spielwahl: Gesund gemeldet, besser Kreuz-Solo (im Schnitt etwa +3,2 statt +0,4 Spielpunkte, Gewinnchance 81 statt 55 %)');
  });
  it('besser kein oder ein anderes Solo', () => {
    expect(text({ played: 'damen', best: 'gesund' })).toContain('Damensolo gespielt, besser kein Solo (');
    expect(text({ played: 'damen', best: 'hochzeit' })).toContain('besser kein Solo, sondern Hochzeit');
    expect(text({ played: 'damen', best: 'buben' })).toContain('Damensolo gespielt, besser Bubensolo');
  });
});
