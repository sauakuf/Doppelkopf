import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { MasterCompare } from '@doppelkopf/engine';
import { AccuracyLine, type AccuracyScore } from '../src/components/Accuracy';

const text = (score: AccuracyScore) => renderToStaticMarkup(<AccuracyLine score={score} onShow={() => {}} />).replace(/<[^>]+>/g, '');
const same: MasterCompare = { trick: 1, played: 'pik-9-1', best: null, loss: 0 };
const other = (trick: number, loss: number): MasterCompare => ({ trick, played: 'pik-A-1', best: 'herz-10-1', loss });

describe('Genauigkeit in der Abrechnung', () => {
  it('zeigt Prozent, Spielpunkte im Schnitt und die teuerste Karte', () => {
    const t = text([same, same, other(3, 0.3), other(5, 0.9)]);
    expect(t).toContain('Genauigkeit: 50 % (2 von 4 Karten wie der Meister)');
    expect(t).toContain('Im Schnitt 0,30 Spielpunkte je Karte schlechter als der Meister, zusammen etwa 1,2');
    expect(t).toContain('Teuerste Karte: Stich 5, Pik Ass statt Herz 10 (etwa 0,9 Spielpunkte)');
  });
  it('nennt keine teuerste Karte, wenn nichts klar gekostet hat', () => {
    const t = text([same, other(2, 0.1)]);
    expect(t).toContain('0,05 Spielpunkte');
    expect(t).not.toContain('Teuerste');
    expect(text([same])).toContain('100 % (1 von 1 Karte wie der Meister)');
    expect(text([same])).toContain('Im Schnitt so gut wie der Meister');
  });
  it('sagt, dass gerechnet wird, und zeigt ohne Ergebnis nichts', () => {
    expect(text(undefined)).toContain('Genauigkeit wird gerechnet …');
    expect(text(null)).toBe('');
  });
});
