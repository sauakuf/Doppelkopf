import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AccuracyLine, type AccuracyScore } from '../src/components/Accuracy';

const text = (score: AccuracyScore | null | undefined) => renderToStaticMarkup(<AccuracyLine score={score} />).replace(/<[^>]+>/g, '');

describe('Genauigkeit in der Abrechnung', () => {
  it('zeigt Prozent und Anzahl', () => {
    expect(text({ same: 7, total: 9 })).toContain('Genauigkeit: 78 % (7 von 9 Karten wie der Meister)');
    expect(text({ same: 1, total: 1 })).toContain('100 % (1 von 1 Karte wie der Meister)');
  });
  it('sagt, dass gerechnet wird, und zeigt ohne Ergebnis nichts', () => {
    expect(text(undefined)).toContain('Genauigkeit wird gerechnet …');
    expect(text(null)).toBe('');
  });
});
