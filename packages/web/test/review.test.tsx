import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ArmutReview, ReservationReview } from '@doppelkopf/engine';
import { ArmutLine } from '../src/components/ArmutLine';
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

describe('Hinweis zur Armut-Rückgabe', () => {
  const armut = (x: Partial<ArmutReview>) =>
    renderToStaticMarkup(<ArmutLine x={{ returned: ['pik-9-1', 'herz-K-1', 'pik-9-2'], best: null, loss: 0, frees: [], ...x }} />).replace(/<[^>]+>/g, '');
  it('mit besserem Vorschlag', () => {
    expect(armut({ best: ['pik-9-1', 'pik-9-2', 'pik-K-1'], loss: 11.6, frees: ['pik'] })).toBe(
      'Armut-Rückgabe: beide Pik 9 und Herz König zurückgegeben, besser beide Pik 9 und Pik König, dann bist du Pik frei (im Schnitt etwa 12 Augen-Wert mehr)',
    );
  });
  it('ohne besseren Vorschlag', () => {
    expect(armut({})).toBe('Armut-Rückgabe: beide Pik 9 und Herz König zurückgegeben, das war in Ordnung ');
  });
});
