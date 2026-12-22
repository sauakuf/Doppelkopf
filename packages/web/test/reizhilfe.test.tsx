import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FORMATS, bidValuesOf } from '@doppelkopf/skat-engine';
import { ReizHilfe, bidTable } from '../src/games/skat/ReizHilfe';

describe('Reizhilfe', () => {
  it('zu dritt: vier Farben, mit/ohne 1 bis 4', () => {
    expect(bidTable(FORMATS.normal).map((r) => [r.kind, ...r.values])).toEqual([
      ['karo', 18, 27, 36, 45],
      ['herz', 20, 30, 40, 50],
      ['pik', 22, 33, 44, 55],
      ['kreuz', 24, 36, 48, 60],
      ['grand', 48, 72, 96, 120],
    ]);
  });

  it('zu fünft: sechs Farben mit Voll und Leer, mit/ohne 1 bis 6', () => {
    const rows = bidTable(FORMATS['fuenf-alle-spielen']);
    expect(rows.map((r) => r.kind)).toEqual(['leer', 'karo', 'herz', 'pik', 'kreuz', 'voll', 'grand']);
    expect(rows[0]!.values).toEqual([16, 24, 32, 40, 48, 56]);
    expect(rows[5]!.values).toEqual([26, 39, 52, 65, 78, 91]);
    expect(rows[6]!.values).toEqual([48, 72, 96, 120, 144, 168]);
  });

  it('jeder Tabellenwert ist ein erlaubter Reizwert', () => {
    for (const f of Object.values(FORMATS)) for (const r of bidTable(f)) for (const v of r.values) expect(bidValuesOf(f)).toContain(v);
  });

  it('zeigt Nullspiele, Schneidergrenze und Namen des Blatts', () => {
    const five = renderToStaticMarkup(<ReizHilfe format={FORMATS['fuenf-geber-setzt-aus']} deck="deutsch" onClose={() => {}} />);
    for (const t of ['Reizhilfe zu fünft', 'Schellen', 'Null ouvert Hand', '59', '135 von 180 Augen', '16 · 18 · 20']) expect(five).toContain(t);
    const three = renderToStaticMarkup(<ReizHilfe format={FORMATS.normal} deck="franzoesisch" onClose={() => {}} />);
    expect(three).toContain('90 von 120 Augen');
    expect(three).not.toContain('Voll');
  });
});
