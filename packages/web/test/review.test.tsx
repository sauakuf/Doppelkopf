import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AnnouncementReview, ArmutReview, ReservationReview } from '@doppelkopf/engine';
import { AnnounceLine } from '../src/components/AnnounceLine';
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
      'Armut-Rückgabe: beide Pik 9 und Herz König zurückgegeben, besser beide Pik 9 und Pik König, dann bist du Pik frei (im Schnitt etwa 12 Punkte mehr, Sieg und Sonderpunkte eingerechnet)',
    );
  });
  it('ohne besseren Vorschlag', () => {
    expect(armut({})).toBe('Armut-Rückgabe: beide Pik 9 und Herz König zurückgegeben, das war in Ordnung ');
  });
});

describe('Hinweis zu Ansagen', () => {
  const line = (x: Partial<AnnouncementReview>) =>
    renderToStaticMarkup(<AnnounceLine x={{ kind: 'missed', trick: 2, cardsBefore: 5, level: 're-kontra', party: 're', chance: 0.84, ...x }} />).replace(/<[^>]+>/g, '');
  it('nicht angesagt', () => {
    expect(line({})).toBe('Ansage, Stich 2: Re nicht angesagt, der Meister hätte es getan (Gewinnchance 84 %)');
    expect(line({ party: 'kontra' })).toContain('Kontra nicht angesagt');
  });
  it('zu mutig: nennt auch, ab wann es sich lohnt', () => {
    expect(line({ kind: 'bold', level: 'keine90', trick: 3, chance: 0.48 })).toBe('Ansage, Stich 3: „keine 90“ war zu mutig (Gewinnchance damit nur 48 %, lohnt sich ab etwa 70 %)');
    expect(line({ kind: 'bold', chance: 0.31 })).toContain('„Re“ war zu mutig (Gewinnchance damit nur 31 %, lohnt sich ab etwa 50 %)');
  });
});
